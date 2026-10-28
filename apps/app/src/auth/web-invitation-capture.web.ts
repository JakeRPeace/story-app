import { cleanupPendingInvitationAtAppStart, parseInvitationFragment } from './pending-invitation';

export type WebInvitationCaptureSnapshot = {
  token?: string;
  sequence: number;
};

const emptySnapshot: WebInvitationCaptureSnapshot = Object.freeze({ sequence: 0 });
let snapshot = emptySnapshot;
const subscribers = new Set<() => void>();

export function getWebInvitationCaptureSnapshot(): WebInvitationCaptureSnapshot {
  return snapshot;
}

export function subscribeToWebInvitationCapture(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => subscribers.delete(subscriber);
}

export function clearCapturedWebInvitationToken(sequence: number) {
  if (snapshot.sequence !== sequence || snapshot.token === undefined) return;
  snapshot = { sequence };
  subscribers.forEach((subscriber) => subscriber());
}

function publishToken(token: string) {
  snapshot = { token, sequence: snapshot.sequence + 1 };
  subscribers.forEach((subscriber) => subscriber());
}

function captureCurrentInvitation() {
  if (typeof window === 'undefined' || typeof window.location?.href !== 'string') return;

  const href = window.location.href;
  const url = new URL(href);
  const hasFragment = href.includes('#');
  const hasTokenQuery = url.searchParams.has('token');
  if (!hasFragment && !hasTokenQuery) return;

  const token = parseInvitationFragment(url.hash);

  url.hash = '';
  url.searchParams.delete('token');
  if (typeof window.history?.replaceState === 'function') {
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
  }

  if (token) publishToken(token);
}

function initializeWebCapture() {
  if (typeof window === 'undefined' || typeof window.location?.href !== 'string') return;

  try {
    const url = new URL(window.location.href);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (window.localStorage) {
      cleanupPendingInvitationAtAppStart(window.localStorage, path === '/auth/callback');
    }
  } catch {
    // Leave pending state alone if the browser URL cannot be inspected.
  }

  try {
    captureCurrentInvitation();
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('hashchange', captureCurrentInvitation);
      window.addEventListener('popstate', captureCurrentInvitation);
    }
  } catch {
    // Browser APIs may be unavailable during startup.
  }
}

try {
  initializeWebCapture();
} catch {
  // Browser APIs may be unavailable during startup.
}
