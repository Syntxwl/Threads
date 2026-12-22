/**
 * Safe local registry of accounts previously signed in on this device.
 *
 * SECURITY CONTRACT:
 * - Stores ONLY non-sensitive display metadata (user id, email, username,
 *   displayName, avatarImage, verified, lastActiveAt).
 * - NEVER stores passwords, access tokens, refresh tokens, or roles/admin flags.
 * - Switching to a non-active account ALWAYS requires real Supabase Auth
 *   re-authentication (signInWithPassword) and server-side role verification.
 */

export interface SavedAccountMeta {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarImage?: string;
  verified?: boolean;
  lastActiveAt: string;
}

const KNOWN_ACCOUNTS_KEY = 'threads_known_accounts_v1';
const MAX_KNOWN_ACCOUNTS = 8;

const EMAIL_BASIC_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeAccountEntry(raw: unknown): SavedAccountMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const email = typeof obj.email === 'string' ? obj.email.trim().toLowerCase() : '';
  const username = typeof obj.username === 'string' ? obj.username.trim() : '';
  const displayName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';
  const avatarImage =
    typeof obj.avatarImage === 'string' && obj.avatarImage.trim().length > 0
      ? obj.avatarImage.trim()
      : undefined;
  const verified = obj.verified === true ? true : undefined;
  const lastActiveAt =
    typeof obj.lastActiveAt === 'string' && obj.lastActiveAt.trim().length > 0
      ? obj.lastActiveAt.trim()
      : new Date().toISOString();

  if (!id || !EMAIL_BASIC_RE.test(email)) return null;

  return {
    id,
    email,
    username: username || email.split('@')[0] || 'user',
    displayName: displayName || username || email.split('@')[0] || 'User',
    ...(avatarImage ? { avatarImage } : {}),
    ...(verified ? { verified: true } : {}),
    lastActiveAt,
  };
}

function sortByRecent(items: SavedAccountMeta[]): SavedAccountMeta[] {
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.lastActiveAt) || 0;
    const tb = Date.parse(b.lastActiveAt) || 0;
    return tb - ta;
  });
}

function writeKnownAccounts(items: SavedAccountMeta[]): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const sanitized = sortByRecent(
      items
        .map((item) => sanitizeAccountEntry(item))
        .filter((item): item is SavedAccountMeta => item !== null)
    ).slice(0, MAX_KNOWN_ACCOUNTS);
    storage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function listKnownAccounts(): SavedAccountMeta[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(KNOWN_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const deduped = new Map<string, SavedAccountMeta>();
    for (const entry of parsed) {
      const clean = sanitizeAccountEntry(entry);
      if (!clean) continue;
      const existing = deduped.get(clean.id);
      if (!existing || Date.parse(clean.lastActiveAt) >= Date.parse(existing.lastActiveAt)) {
        deduped.set(clean.id, clean);
      }
    }
    return sortByRecent(Array.from(deduped.values())).slice(0, MAX_KNOWN_ACCOUNTS);
  } catch {
    return [];
  }
}

export function rememberAccount(
  input: Omit<SavedAccountMeta, 'lastActiveAt'> & { lastActiveAt?: string }
): SavedAccountMeta[] {
  const existing = listKnownAccounts();
  const prev = existing.find((item) => item.id === input.id);
  const candidate = sanitizeAccountEntry({
    id: input.id,
    email: input.email || prev?.email || '',
    username: input.username || prev?.username || '',
    displayName: input.displayName || prev?.displayName || '',
    avatarImage: input.avatarImage ?? prev?.avatarImage,
    verified: input.verified ?? prev?.verified,
    lastActiveAt: input.lastActiveAt || new Date().toISOString(),
  });
  if (!candidate) return existing;

  const next = sortByRecent([
    candidate,
    ...existing.filter((item) => item.id !== candidate.id && item.email !== candidate.email),
  ]).slice(0, MAX_KNOWN_ACCOUNTS);

  writeKnownAccounts(next);
  return next;
}

export function removeKnownAccount(userId: string): SavedAccountMeta[] {
  const next = listKnownAccounts().filter((item) => item.id !== userId);
  writeKnownAccounts(next);
  return next;
}

export function clearKnownAccounts(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(KNOWN_ACCOUNTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const SAVED_ACCOUNTS_STORAGE_KEY = KNOWN_ACCOUNTS_KEY;
