/**
 * Carries "the person tapped Play Next Story" across the route change, so the
 * next Story starts playing without a second tap. PRD §9.16 asks that sound
 * never start on its own; here it starts only because of that tap.
 *
 * Kept in memory rather than in the URL: a shared or reloaded link never
 * autoplays, and nothing about it is rendered, so web hydration is unaffected.
 */
let pendingStoryId: string | undefined;

export function requestAutoplay(storyId: string): void {
  pendingStoryId = storyId;
}

/** True once for the Story that was requested; clears the request either way. */
export function consumeAutoplay(storyId: string): boolean {
  const requested = pendingStoryId === storyId;
  pendingStoryId = undefined;
  return requested;
}
