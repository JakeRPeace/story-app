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
  if (typeof window === 'undefined') return;

  const href = window.location.href;
  const url = new URL(href);
  const hasFragment = href.includes('#');
  const hasTokenQuery = url.searchParams.has('token');
  if (!hasFragment && !hasTokenQuery) return;

  const fragmentToken = parseInvitationFragment(url.hash);
  const queryToken = url.searchParams.get('token');
  const queryTokenString = queryToken === null
    ? undefined
    : new URLSearchParams([['token', queryToken]]).toString();
  const token = fragmentToken ?? parseInvitationFragment(queryTokenString);

  url.hash = '';
  url.searchParams.delete('token');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);

  if (token) publishToken(token);
}

function initializeWebCapture() {
  if (typeof window === 'undefined') return;

  try {
    const url = new URL(window.location.href);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    cleanupPendingInvitationAtAppStart(window.localStorage, path === '/auth/callback');
  } catch {
    // Leave pending state alone if the browser URL cannot be inspected.
  }

  captureCurrentInvitation();
  window.addEventListener('hashchange', captureCurrentInvitation);
  window.addEventListener('popstate', captureCurrentInvitation);
}

initializeWebCapture();
