/** Local, in-memory diagnostics. Never retain raw errors or user content. */
export type VisibleFailure = { id: number; source: string; phase?: string; code?: string; status?: number; message: string; count: number };
let failures: VisibleFailure[] = [];
let sequence = 0;
const listeners = new Set<() => void>();
const safeToken = (value?: string) => value && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : undefined;

// Provider text may contain arbitrary story content or credentials. Only known system
// messages are shown; everything else is replaced with a useful generic explanation.
export function safeMessage(message?: string): string {
  const text = message?.trim().toLowerCase();
  const reasons: Record<string, string> = {
    'network request failed': 'The network request failed. Check your connection and try again.',
    'failed to fetch': 'The network request failed. Check your connection and try again.',
    'network error': 'The network request failed. Check your connection and try again.',
    'load failed': 'The network request failed. Check your connection and try again.',
    'permission denied': 'The service denied access. Check your account access and try again.',
    'jwt expired': 'Your session expired. Sign in again and retry.',
    'invalid jwt': 'Your session could not be verified. Sign in again and retry.',
    'no space left on device': 'There is not enough space on this device. Free space and try again.',
  };
  return (text && reasons[text]) || 'The operation could not be completed. Please try again.';
}

export function addVisibleFailure(input: { source: string; phase?: string; code?: string; status?: number; message?: string }): void {
  const source = safeToken(input.source) ?? 'other';
  const phase = safeToken(input.phase);
  const code = safeToken(input.code);
  const status = typeof input.status === 'number' && Number.isInteger(input.status) && input.status >= 100 && input.status <= 599 ? input.status : undefined;
  const systemMessage = safeMessage(input.message);
  const explanations: Record<string, string> = { 'library.local': 'Saved data on this device could not be opened. Try again.', 'library.remote': 'Your Library could not be loaded from the server. Check your connection and try again.', 'auth.load': 'Your account could not be loaded or signed in. Check your connection and try again.', 'auth.refresh': 'Your account could not be refreshed. Check your connection and try again.', recording: 'The recording operation could not be completed. Your draft may still be available; try again.', 'story.media': 'The video could not be played. Check your connection and try again.', 'story.load': 'The Story operation could not be completed. Try again.', mux: 'The upload could not be completed. Check your connection and try again.' };
  const message = systemMessage !== 'The operation could not be completed. Please try again.' ? systemMessage : explanations[source] ?? systemMessage;
  const existing = failures.find((item) => item.source === source && item.phase === phase && item.code === code && item.status === status && item.message === message);
  if (existing) failures = failures.map((item) => item.id === existing.id ? { ...item, count: item.count + 1 } : item);
  else failures = [...failures, { id: ++sequence, source, phase, code, status, message, count: 1 }];
  listeners.forEach((listener) => listener());
}
export function dismissVisibleFailure(id: number): void {
  failures = failures.filter((item) => item.id !== id);
  listeners.forEach((listener) => listener());
}
export function getVisibleFailures(): VisibleFailure[] { return failures; }
export function subscribeVisibleFailures(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
