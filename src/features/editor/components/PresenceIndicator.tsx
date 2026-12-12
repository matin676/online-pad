import React, { memo, useState, useEffect } from 'react';
import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  query,
  serverTimestamp,
  deleteDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../../../services/firebase';
import { Box, Tooltip, Avatar, AvatarGroup, Typography } from '@mui/material';
import { Users } from 'lucide-react';
import { isValidSlug, safeGetClientId } from '../../../utils/security';

interface PresenceProps {
  slug: string;
}

const MAX_RENDERED_AVATARS = 3;

export const PresenceIndicator: React.FC<PresenceProps> = memo(({ slug }) => {
  const [activeUsers, setActiveUsers] = useState<number>(0);
  const [userId] = useState(() => safeGetClientId());

  useEffect(() => {
    if (!isValidSlug(slug)) return;

    const userRef = doc(db, 'pads', slug, 'presence', userId);
    const updateHeartbeat = () => {
      if (document.visibilityState === 'hidden') return;
      setDoc(userRef, { lastSeen: serverTimestamp() }, { merge: true }).catch(() => {
        // Ignore transient offline/permission heartbeat errors
      });
    };

    updateHeartbeat();
    const interval = setInterval(updateHeartbeat, 30_000);
    document.addEventListener('visibilitychange', updateHeartbeat);

    const presenceRef = collection(db, 'pads', slug, 'presence');
    const q = query(presenceRef);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const sixtySecondsAgo = Date.now() - 60_000;
        let count = 0;
        for (const snap of snapshot.docs) {
          const lastSeen = snap.data().lastSeen as Timestamp | undefined;
          if (lastSeen?.toMillis && lastSeen.toMillis() > sixtySecondsAgo) {
            count++;
          }
        }
        setActiveUsers(count);
      },
      () => {
        setActiveUsers(0);
      },
    );

    const handlePageHide = () => {
      deleteDoc(userRef).catch(() => {});
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', updateHeartbeat);
      window.removeEventListener('pagehide', handlePageHide);
      deleteDoc(userRef).catch(() => {});
      unsubscribe();
    };
  }, [slug, userId]);

  if (activeUsers <= 0) return null;

  const avatarCount = Math.min(activeUsers, MAX_RENDERED_AVATARS);

  return (
    <Tooltip title={`${activeUsers} user${activeUsers > 1 ? 's' : ''} currently editing`}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 1, color: 'text.secondary' }}>
        <AvatarGroup max={MAX_RENDERED_AVATARS} sx={{ '& .MuiAvatar-root': { width: 24, height: 24, fontSize: '0.75rem' } }}>
          {Array.from({ length: avatarCount }, (_, i) => (
            <Avatar key={i} sx={{ bgcolor: 'primary.light' }}>
              <Users size={14} />
            </Avatar>
          ))}
        </AvatarGroup>
        <Typography variant="caption" sx={{ fontWeight: 600 }}>
          {activeUsers}
        </Typography>
      </Box>
    </Tooltip>
  );
});

PresenceIndicator.displayName = 'PresenceIndicator';
