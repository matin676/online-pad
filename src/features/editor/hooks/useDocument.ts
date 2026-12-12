import { useState, useEffect, useRef, useCallback } from 'react';
import {
  doc,
  onSnapshot,
  setDoc,
  collection,
  addDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../../../services/firebase';
import {
  getUtf8ByteLength,
  isValidSlug,
  MAX_DOCUMENT_BYTES,
} from '../../../utils/security';

const DEBOUNCE_MS = 500;
const VERSION_INTERVAL_MS = 30_000; // Save a version snapshot every 30s of changes

export type SyncStatus = 'connecting' | 'syncing' | 'ready' | 'error';
export type ExpiryOption = 'never' | '1h' | '24h' | '7d';

export const useDocument = (slug: string) => {
  const [localText, setLocalText] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [sizeError, setSizeError] = useState<string | null>(null);

  // Refs to avoid stale closures across async boundaries and rapid pad switches
  const pendingWriteRef = useRef<string | null>(null);
  const clearExpiryOnNextWriteRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slugRef = useRef(slug);
  const isLockedRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const latestEditSeqRef = useRef(0);
  const lastVersionTextRef = useRef('');
  const lastVersionTimeRef = useRef(0);

  slugRef.current = slug;
  isLockedRef.current = isLocked;

  // ── Save a version snapshot ──────────────────────────────────────
  const saveVersion = useCallback(async (content: string, sessionToken: number, targetSlug: string) => {
    if (!isValidSlug(targetSlug)) return;
    const now = Date.now();
    if (content === lastVersionTextRef.current) return;
    if (now - lastVersionTimeRef.current < VERSION_INTERVAL_MS) return;
    if (getUtf8ByteLength(content) > MAX_DOCUMENT_BYTES) return;

    try {
      const versionsRef = collection(db, 'documents', targetSlug, 'versions');
      await addDoc(versionsRef, {
        content,
        charCount: content.length,
        savedAt: serverTimestamp(),
      });
      if (sessionToken === sessionTokenRef.current) {
        lastVersionTextRef.current = content;
        lastVersionTimeRef.current = now;
      }
    } catch (err) {
      console.error('Version save error:', err);
    }
  }, []);

  // ── Write to Firestore (called after debounce or visibility flush) ─
  const flushToFirestore = useCallback(
    async (text: string, seq: number, sessionToken: number, targetSlug: string) => {
      if (!isValidSlug(targetSlug)) return;
      if (getUtf8ByteLength(text) > MAX_DOCUMENT_BYTES) {
        if (sessionToken === sessionTokenRef.current) {
          setSizeError(`Document exceeds the ${Math.round(MAX_DOCUMENT_BYTES / 1000)} KB limit.`);
          setSyncStatus('error');
        }
        return;
      }

      const docRef = doc(db, 'documents', targetSlug);
      const shouldClearExpiry = clearExpiryOnNextWriteRef.current;

      try {
        await setDoc(
          docRef,
          {
            content: text,
            lastUpdated: serverTimestamp(),
            ...(shouldClearExpiry ? { expiresAt: null } : {}),
          },
          { merge: true },
        );

        if (sessionToken !== sessionTokenRef.current) return;

        if (shouldClearExpiry) {
          clearExpiryOnNextWriteRef.current = false;
          setIsExpired(false);
          setExpiresAt(null);
        }

        // Save throttled version snapshot
        void saveVersion(text, sessionToken, targetSlug);

        // Only clear pending state if no newer local edits happened while writing
        if (latestEditSeqRef.current === seq) {
          pendingWriteRef.current = null;
          setSyncStatus('ready');
        }
      } catch (err) {
        console.error('Save error:', err);
        if (sessionToken === sessionTokenRef.current && latestEditSeqRef.current === seq) {
          pendingWriteRef.current = null;
          setSyncStatus('error');
        }
      }
    },
    [saveVersion],
  );

  // ── Immediate flush helper for tab close / hide / unmount ────────
  const flushPendingNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingWriteRef.current !== null && isValidSlug(slugRef.current)) {
      const textToWrite = pendingWriteRef.current;
      const seq = latestEditSeqRef.current;
      const token = sessionTokenRef.current;
      const targetSlug = slugRef.current;
      void flushToFirestore(textToWrite, seq, token, targetSlug);
    }
  }, [flushToFirestore]);

  // ── Real-time Firestore listener ──────────────────────────────────
  useEffect(() => {
    // Advance session token so in-flight writes from previous slug cannot pollute state
    sessionTokenRef.current += 1;
    const activeToken = sessionTokenRef.current;

    // Immediately reset pad-scoped UI state to prevent cross-pad content leakage
    setLocalText('');
    setIsLocked(false);
    setExpiresAt(null);
    setIsExpired(false);
    setSizeError(null);
    pendingWriteRef.current = null;
    clearExpiryOnNextWriteRef.current = false;
    lastVersionTextRef.current = '';
    lastVersionTimeRef.current = 0;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!isValidSlug(slug)) {
      setSyncStatus('error');
      return;
    }

    setSyncStatus('connecting');
    const docRef = doc(db, 'documents', slug);

    const unsubscribe = onSnapshot(
      docRef,
      (docSnap) => {
        if (activeToken !== sessionTokenRef.current) return;

        if (docSnap.exists()) {
          const data = docSnap.data();
          const content = typeof data.content === 'string' ? data.content : '';
          const locked = Boolean(data.isLocked);
          const expiry = data.expiresAt as Timestamp | undefined;
          const expiryDate = expiry?.toDate ? expiry.toDate() : null;
          const expiredNow = Boolean(expiryDate && expiryDate.getTime() <= Date.now());

          if (expiredNow) {
            setIsExpired(true);
            setExpiresAt(expiryDate);
            setIsLocked(false);
            if (pendingWriteRef.current === null) {
              // Enforce expiration client-side even before Firestore TTL purges the doc
              setLocalText('');
              setSyncStatus('ready');
            }
            return;
          }

          setIsExpired(false);
          setIsLocked(locked);
          setExpiresAt(expiryDate);

          if (pendingWriteRef.current !== null) {
            // Only accept echo once server confirms write (not local latency compensation)
            if (
              !docSnap.metadata.hasPendingWrites &&
              debounceTimerRef.current === null &&
              content === pendingWriteRef.current
            ) {
              pendingWriteRef.current = null;
              setSyncStatus('ready');
            }
          } else {
            setLocalText(content);
            setSyncStatus(docSnap.metadata.hasPendingWrites ? 'syncing' : 'ready');
          }
        } else {
          if (pendingWriteRef.current === null) {
            setLocalText('');
          }
          setIsExpired(false);
          setIsLocked(false);
          setExpiresAt(null);
          setSyncStatus('ready');
        }
      },
      (error) => {
        if (activeToken !== sessionTokenRef.current) return;
        console.error('Firestore error:', error);
        setSyncStatus('error');
      },
    );

    return () => {
      unsubscribe();

      // Flush pending writes targeting this exact slug before switching
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (pendingWriteRef.current !== null && isValidSlug(slug)) {
        const finalText = pendingWriteRef.current;
        if (getUtf8ByteLength(finalText) <= MAX_DOCUMENT_BYTES) {
          const finalDocRef = doc(db, 'documents', slug);
          setDoc(
            finalDocRef,
            {
              content: finalText,
              lastUpdated: serverTimestamp(),
              ...(clearExpiryOnNextWriteRef.current ? { expiresAt: null } : {}),
            },
            { merge: true },
          ).catch((err) => console.error('Flush-on-unmount error:', err));
        }
      }
    };
  }, [slug]);

  // ── Automatic expiration check while tab stays open ───────────────
  useEffect(() => {
    if (!expiresAt || isExpired) return;
    const msRemaining = expiresAt.getTime() - Date.now();
    if (msRemaining <= 0) {
      setIsExpired(true);
      setLocalText('');
      return;
    }
    // Cap timer delay to avoid 32-bit setTimeout overflow (~24.8 days)
    const safeDelay = Math.min(msRemaining, 2_147_483_647);
    const timer = setTimeout(() => {
      if (expiresAt.getTime() <= Date.now()) {
        setIsExpired(true);
        setLocalText('');
        pendingWriteRef.current = null;
      }
    }, safeDelay);
    return () => clearTimeout(timer);
  }, [expiresAt, isExpired]);

  // ── Flush on tab hide, pagehide, and warn if unsaved on unload ────
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingNow();
      }
    };

    const handlePageHide = () => {
      flushPendingNow();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingWriteRef.current !== null || debounceTimerRef.current !== null) {
        flushPendingNow();
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [flushPendingNow]);

  // ── Public: update document text (debounced + size checked) ───────
  const updateDocument = useCallback(
    (newText: string): boolean => {
      if (isLockedRef.current || !isValidSlug(slugRef.current)) return false;

      if (getUtf8ByteLength(newText) > MAX_DOCUMENT_BYTES) {
        setSizeError(`Document limit is ${Math.round(MAX_DOCUMENT_BYTES / 1000)} KB.`);
        return false;
      }

      setSizeError(null);
      if (isExpired) {
        clearExpiryOnNextWriteRef.current = true;
        setIsExpired(false);
      }

      latestEditSeqRef.current += 1;
      const editSeq = latestEditSeqRef.current;
      const token = sessionTokenRef.current;
      const targetSlug = slugRef.current;

      setLocalText(newText);
      pendingWriteRef.current = newText;
      setSyncStatus('syncing');

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void flushToFirestore(newText, editSeq, token, targetSlug);
      }, DEBOUNCE_MS);

      return true;
    },
    [flushToFirestore, isExpired],
  );

  // ── Public: reset an expired pad ──────────────────────────────────
  const resetExpiredPad = useCallback(async () => {
    if (!isValidSlug(slugRef.current)) return;
    const token = sessionTokenRef.current;
    const docRef = doc(db, 'documents', slugRef.current);
    setLocalText('');
    setIsExpired(false);
    setExpiresAt(null);
    pendingWriteRef.current = null;
    clearExpiryOnNextWriteRef.current = false;
    try {
      await setDoc(
        docRef,
        { content: '', expiresAt: null, isLocked: false, lastUpdated: serverTimestamp() },
        { merge: true },
      );
      if (token === sessionTokenRef.current) {
        setSyncStatus('ready');
      }
    } catch (err) {
      console.error('Reset expired pad error:', err);
      if (token === sessionTokenRef.current) {
        setSyncStatus('error');
      }
    }
  }, []);

  // ── Public: toggle document lock ──────────────────────────────────
  const toggleLock = useCallback(async () => {
    if (!isValidSlug(slugRef.current)) return;
    const docRef = doc(db, 'documents', slugRef.current);
    const nextState = !isLockedRef.current;
    setIsLocked(nextState);
    try {
      await setDoc(docRef, { isLocked: nextState }, { merge: true });
    } catch (err) {
      console.error('Lock error:', err);
      setIsLocked(!nextState);
    }
  }, []);

  // ── Public: set document expiry ───────────────────────────────────
  const setExpiry = useCallback(async (option: ExpiryOption) => {
    if (!isValidSlug(slugRef.current)) return;
    const docRef = doc(db, 'documents', slugRef.current);

    let expiryDate: Date | null = null;
    if (option !== 'never') {
      expiryDate = new Date();
      switch (option) {
        case '1h':
          expiryDate.setHours(expiryDate.getHours() + 1);
          break;
        case '24h':
          expiryDate.setHours(expiryDate.getHours() + 24);
          break;
        case '7d':
          expiryDate.setDate(expiryDate.getDate() + 7);
          break;
      }
    }

    try {
      await setDoc(
        docRef,
        { expiresAt: expiryDate ? Timestamp.fromDate(expiryDate) : null },
        { merge: true },
      );
      setExpiresAt(expiryDate);
      setIsExpired(false);
    } catch (err) {
      console.error('Expiry error:', err);
    }
  }, []);

  return {
    text: localText,
    isLocked,
    isExpired,
    sizeError,
    clearSizeError: useCallback(() => setSizeError(null), []),
    resetExpiredPad,
    updateDocument,
    toggleLock,
    syncStatus,
    expiresAt,
    setExpiry,
  };
};
