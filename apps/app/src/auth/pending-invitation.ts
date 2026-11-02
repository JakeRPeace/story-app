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
let pendingInvitationStartupCleanup: Promise<void> = Promise.resolve();

/** Remove unusable pending invitations once app startup reaches the root layout. */
export function cleanupPendingInvitationAtAppStart(
  storage: PendingInvitationStorage,
  readersEnabled: boolean,
  now = Date.now(),
  isAuthCallbackRoute = false,
): Promise<void> {
  const previousCleanup = pendingInvitationStartupCleanup;
  const previousSaves = [...inFlightSaves];
  const cleanup = (async () => {
    await Promise.allSettled([...previousSaves, previousCleanup]);
    try {
      if (!readersEnabled) {
        if (!isAuthCallbackRoute) await storage.removeItem(PENDING_INVITATION_KEY);
      } else {
        await loadPendingInvitation(storage, now);
      }
    } catch {
      // Storage can be unavailable during app startup.
    }
  })();
  pendingInvitationStartupCleanup = cleanup;
  void cleanup.finally(() => {
    if (pendingInvitationStartupCleanup === cleanup) pendingInvitationStartupCleanup = Promise.resolve();
  });
  return cleanup;
}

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

type InvitationSignInClient = {
  auth: {
    signInWithOtp(input: {
      email: string;
      options: { emailRedirectTo: string; shouldCreateUser: true };
    }): Promise<{ error: unknown | null }>;
  };
};

/** Capture the invitation epoch synchronously before client or storage work can yield. */
export async function sendSignInLink(options: {
  token?: string;
  email: string;
  sending: boolean;
  getEpoch: () => number;
  getClient: () => Promise<InvitationSignInClient>;
  getStorage: () => PendingInvitationStorage;
  resolveCallback: () => string;
  now?: () => number;
  setSending: (value: boolean) => void;
  setError: (value: string) => void;
  setSent: () => void;
  setInviteSignIn: () => void;
  clearCode: () => void;
}): Promise<void> {
  const epoch = options.getEpoch();
  const normalizedEmail = options.email.trim().toLowerCase();
  if (!options.token || options.sending) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    options.setError('Enter a valid email address.');
    return;
  }
  options.setSending(true);
  options.setError('');
  try {
    const client = await options.getClient();
    const callback = options.resolveCallback();
    await savePendingInvitation(options.token, options.getStorage(), (options.now ?? Date.now)(), epoch);
    if (epoch !== options.getEpoch()) return;
    const { error } = await client.auth.signInWithOtp({
      email: normalizedEmail,
      options: { emailRedirectTo: callback, shouldCreateUser: true },
    });
    if (error) throw new Error();
    if (epoch !== options.getEpoch()) return;
    options.setSent();
  } catch {
    if (epoch !== options.getEpoch()) return;
    options.clearCode();
    options.setError('We couldn’t send a sign-in link. Check the email address and try again.');
    options.setInviteSignIn();
  } finally {
    options.setSending(false);
  }
}

/** Clear the pending invitation completely before loading auth or signing out. */
export async function switchAccount(
  clearPending: () => Promise<void>,
  getClient: () => Promise<{ auth: { signOut(): Promise<{ error: unknown | null }> } }>,
  onError?: (error: unknown) => void,
): Promise<void> {
  try {
    await clearPending();
    const client = await getClient();
    const { error } = await client.auth.signOut();
    if (error) throw error;
  } catch (error) {
    onError?.(error);
    throw error;
  }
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
  const previousStartupCleanup = pendingInvitationStartupCleanup;
  const write = Promise.resolve().then(async () => {
    await Promise.allSettled([...previousCleanups, previousStartupCleanup]);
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
