/**
 * Carries "the person tapped Play Next Story" across the route change, so the
 * next Story starts playing without a second tap. PRD §9.16 asks that sound
 * never start on its own; here it starts only because of that tap.
 *
 * Kept in memory rather than in the URL: a shared or reloaded link never
 * autoplays, and nothing about it is rendered, so web hydration is unaffected.
 * The request expires after AUTOPLAY_REQUEST_TTL_MS and is cleared when the
 * Bookshelf mounts, so it can't go stale if the navigation never happens.
 */
export const AUTOPLAY_REQUEST_TTL_MS = 5000;

let pendingStoryId: string | undefined;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

export function clearAutoplayRequest(): void {
  pendingStoryId = undefined;
  if (expiryTimer !== undefined) {
    clearTimeout(expiryTimer);
    expiryTimer = undefined;
  }
}

export function requestAutoplay(storyId: string): void {
  clearAutoplayRequest();
  pendingStoryId = storyId;
  expiryTimer = setTimeout(clearAutoplayRequest, AUTOPLAY_REQUEST_TTL_MS);
}

/** True once for the Story that was requested; clears the request either way. */
export function consumeAutoplay(storyId: string): boolean {
  const requested = pendingStoryId === storyId;
  clearAutoplayRequest();
  return requested;
}
