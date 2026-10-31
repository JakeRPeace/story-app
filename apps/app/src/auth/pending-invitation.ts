const PENDING_INVITATION_KEY = 'family-story.pending-invitation';
const PENDING_INVITATION_TTL_MS = 60 * 60 * 1000;
const CALLBACK_SENSITIVE_PARAMS = ['code', 'token_hash', 'type', 'invitation', 'token'];

export type PendingInvitationStorage = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};

function isValidInvitationToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{20,200}$/.test(token);
}

function isValidPendingInvitationEntry(entry: unknown, now: number): entry is { token: string; expiresAt: number } {
  return typeof entry === 'object' && entry !== null &&
    isValidInvitationToken((entry as { token?: unknown }).token) &&
    typeof (entry as { expiresAt?: unknown }).expiresAt === 'number' &&
    Number.isFinite((entry as { expiresAt: number }).expiresAt) &&
    (entry as { expiresAt: number }).expiresAt > now &&
    (entry as { expiresAt: number }).expiresAt <= now + PENDING_INVITATION_TTL_MS;
}

export function parseInvitationFragment(hash: string | undefined): string | undefined {
  if (hash === undefined) return undefined;
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  if (fragment.startsWith('?')) return undefined;

  const token = new URLSearchParams(fragment).get('token');
  return isValidInvitationToken(token) ? token : undefined;
}

/** Return the callback path with auth credentials and its fragment removed. */
export function cleanCallbackUrl(href: string): string {
  const url = new URL(href, 'https://callback.example.com');
  for (const parameter of CALLBACK_SENSITIVE_PARAMS) url.searchParams.delete(parameter);
  return `${url.pathname}${url.search}`;
}

/** Clear invalid or expired pending invitations at web app startup. */
export function cleanupPendingInvitationAtAppStart(
  storage: { getItem(key: string): string | null; removeItem(key: string): void },
  now = Date.now(),
): void {
  try {
    const stored = storage.getItem(PENDING_INVITATION_KEY);
    if (stored === null) return;

    let entry: unknown;
    try {
      entry = JSON.parse(stored);
    } catch {
      storage.removeItem(PENDING_INVITATION_KEY);
      return;
    }

    if (!isValidPendingInvitationEntry(entry, now)) storage.removeItem(PENDING_INVITATION_KEY);
  } catch {
    // Local storage can be unavailable in restricted browser contexts.
  }
}

export function declineFailureMapsToExpiredInvitation(code: unknown, message: unknown): boolean {
  return code === 'INVITATION_UNAVAILABLE' ||
    (typeof message === 'string' && /\bexpired\b/i.test(message));
}

// EMAIL_MISMATCH clears only the stored copy: the in-memory token still powers
// "Use the invited email", and sendSignInLink re-saves it for the new account.
export function shouldClearPendingInvitation(result: unknown): boolean {
  return result === 'accepted' || result === 'declined' || result === 'INVITATION_UNAVAILABLE' || result === 'EMAIL_MISMATCH';
}

let invitationEpoch = 0;
const epochListeners = new Set<() => void>();
export function subscribePendingInvitationEpoch(listener: () => void): () => void {
  epochListeners.add(listener);
  return () => { epochListeners.delete(listener); };
}
const inFlightSaves = new Set<Promise<void>>();
const inFlightSignOutCleanups = new Set<Promise<void>>();

export function getPendingInvitationEpoch(): number { return invitationEpoch; }

// Invalidate old callbacks synchronously, then wait for writes before the final clear.
export async function clearPendingInvitationOnSignOut(storage: PendingInvitationStorage): Promise<void> {
  invitationEpoch += 1;
  epochListeners.forEach((listener) => listener());
  const previousCleanups = [...inFlightSignOutCleanups];
  const cleanup = (async () => {
    await Promise.allSettled([...inFlightSaves, ...previousCleanups]);
    await clearPendingInvitation(storage);
  })();
  inFlightSignOutCleanups.add(cleanup);
  try { await cleanup; } finally { inFlightSignOutCleanups.delete(cleanup); }
}

export async function savePendingInvitation(
  token: string,
  storage: PendingInvitationStorage,
  now = Date.now(),
  epoch = invitationEpoch,
): Promise<void> {
  if (!isValidInvitationToken(token)) throw new Error('Invalid invitation token');
  if (epoch !== invitationEpoch) return;
  const previousCleanups = [...inFlightSignOutCleanups];
  const write = Promise.resolve().then(async () => {
    await Promise.allSettled(previousCleanups);
    if (epoch !== invitationEpoch) return;
    await storage.setItem(PENDING_INVITATION_KEY, JSON.stringify({ token, expiresAt: now + PENDING_INVITATION_TTL_MS }));
  });
  inFlightSaves.add(write);
  try { await write; } finally { inFlightSaves.delete(write); }
}

export async function loadPendingInvitation(
  storage: PendingInvitationStorage,
  now = Date.now(),
): Promise<string | undefined> {
  const stored = await storage.getItem(PENDING_INVITATION_KEY);
  if (stored === null) return undefined;

  let entry: unknown;
  try {
    entry = JSON.parse(stored);
  } catch {
    await storage.removeItem(PENDING_INVITATION_KEY);
    return undefined;
  }

  if (!isValidPendingInvitationEntry(entry, now)) {
    await storage.removeItem(PENDING_INVITATION_KEY);
    return undefined;
  }

  return (entry as { token: string }).token;
}

export async function clearPendingInvitation(storage: PendingInvitationStorage): Promise<void> {
  await storage.removeItem(PENDING_INVITATION_KEY);
}
