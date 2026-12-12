import { ThemeMode, AccentColor } from '../theme';

export const MAX_SLUG_LENGTH = 64;
export const MAX_DOCUMENT_BYTES = 750_000; // ~750 KB, safely under Firestore's 1 MiB document limit
export const MAX_IMPORT_FILE_BYTES = 750_000;
export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 28;

const VALID_SLUG_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const RESERVED_SLUGS = new Set(['shortcuts']);
const FIRESTORE_RESERVED_ID_REGEX = /^__.*__$/;
const SAFE_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

const RECENT_PADS_KEY = 'onlinepad-recents';
const FONT_SIZE_KEY = 'onlinepad-fontsize';
const LINE_NUMS_KEY = 'onlinepad-linenums';
const MODE_KEY = 'onlinepad-mode';
const ACCENT_KEY = 'onlinepad-accent';
const USER_ID_KEY = 'onlinepad-user-id';

const VALID_MODES = new Set<ThemeMode>(['light', 'dark']);
const VALID_ACCENTS = new Set<AccentColor>(['purple', 'blue', 'green', 'rose', 'orange']);

/**
 * Normalizes user-entered text into a safe, URL- and Firestore-compatible pad slug.
 */
export function normalizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, MAX_SLUG_LENGTH);

  if (!cleaned || FIRESTORE_RESERVED_ID_REGEX.test(cleaned) || RESERVED_SLUGS.has(cleaned.toLowerCase())) {
    return '';
  }

  return cleaned;
}

/**
 * Validates a pad slug from route params or storage.
 * Prevents path traversal (., ..), multi-segment paths, reserved routes, and Firestore reserved IDs.
 */
export function isValidSlug(slug: string | undefined | null): slug is string {
  if (!slug || typeof slug !== 'string') return false;
  if (slug === '.' || slug === '..') return false;
  if (FIRESTORE_RESERVED_ID_REGEX.test(slug)) return false;
  if (RESERVED_SLUGS.has(slug.toLowerCase())) return false;
  return VALID_SLUG_REGEX.test(slug);
}

/**
 * Sanitizes a slug or name for safe use in downloaded filenames.
 */
export function sanitizeFilename(name: string, fallback = 'document'): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || fallback;
}

/**
 * Measures UTF-8 byte length accurately for Firestore document size checks.
 */
export function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 3;
}

/**
 * Strict URL sanitizer for Markdown links/images and external URLs.
 * Allows only https:, http:, mailto:, and same-document #fragment anchors.
 * Blocks javascript:, data:, vbscript:, file:, blob:, and protocol-relative (//) URLs.
 */
export function sanitizeExternalUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';

  // Strip ASCII control chars and leading/trailing whitespace before inspecting scheme
  const trimmed = rawUrl.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim();
  if (!trimmed) return '';

  // Allow safe internal hash fragments (e.g. #section-name)
  if (trimmed.startsWith('#')) {
    return trimmed;
  }

  // Block protocol-relative URLs (//evil.com) and relative paths that could break HashRouter
  if (trimmed.startsWith('//') || trimmed.startsWith('/')) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    if (SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return parsed.href;
    }
  } catch {
    // Reject malformed URLs or unknown schemes
    return '';
  }

  return '';
}

/**
 * Safe localStorage readers/writers with schema validation.
 */
export function safeGetRecentPads(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_PADS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && isValidSlug(item) && !seen.has(item)) {
        seen.add(item);
        valid.push(item);
        if (valid.length >= 10) break;
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function safeAddRecentPad(slug: string): void {
  if (!isValidSlug(slug)) return;
  try {
    const current = safeGetRecentPads().filter((s) => s !== slug);
    const updated = [slug, ...current].slice(0, 10);
    localStorage.setItem(RECENT_PADS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function safeRemoveRecentPad(slug: string): string[] {
  try {
    const updated = safeGetRecentPads().filter((s) => s !== slug);
    localStorage.setItem(RECENT_PADS_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function safeGetFontSize(fallback = 16): number {
  try {
    const raw = localStorage.getItem(FONT_SIZE_KEY);
    if (!raw) return fallback;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, parsed));
  } catch {
    return fallback;
  }
}

export function safeSetFontSize(size: number): void {
  try {
    const clamped = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
    localStorage.setItem(FONT_SIZE_KEY, String(clamped));
  } catch {
    // Ignore storage errors
  }
}

export function safeGetLineNumbers(): boolean {
  try {
    return localStorage.getItem(LINE_NUMS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function safeSetLineNumbers(enabled: boolean): void {
  try {
    localStorage.setItem(LINE_NUMS_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function safeGetThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(MODE_KEY) as ThemeMode;
    return VALID_MODES.has(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function safeSetThemeMode(mode: ThemeMode): void {
  try {
    if (VALID_MODES.has(mode)) {
      localStorage.setItem(MODE_KEY, mode);
    }
  } catch {
    // Ignore storage errors
  }
}

export function safeGetAccentColor(): AccentColor {
  try {
    const raw = localStorage.getItem(ACCENT_KEY) as AccentColor;
    return VALID_ACCENTS.has(raw) ? raw : 'purple';
  } catch {
    return 'purple';
  }
}

export function safeSetAccentColor(accent: AccentColor): void {
  try {
    if (VALID_ACCENTS.has(accent)) {
      localStorage.setItem(ACCENT_KEY, accent);
    }
  } catch {
    // Ignore storage errors
  }
}

export function safeGetClientId(): string {
  const validIdRegex = /^[a-zA-Z0-9_-]{8,64}$/;
  try {
    const existing = localStorage.getItem(USER_ID_KEY);
    if (existing && validIdRegex.test(existing)) {
      return existing;
    }
  } catch {
    // Continue to generate
  }

  let newId = '';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    newId = crypto.randomUUID();
  } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    newId = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    newId = `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  try {
    localStorage.setItem(USER_ID_KEY, newId);
  } catch {
    // Ignore storage errors
  }
  return newId;
}
