export const UNTITLED_STORY_TITLE = 'Untitled Story';
export const PERSONAL_STORY_FALLBACK_TITLE = UNTITLED_STORY_TITLE;
/** Used when a Reader's name is missing, e.g. "Read by someone special". */
export const READER_FALLBACK_NAME = 'someone special';

/** Match the SQL deletion-list normalization for prompt and Book title fallbacks. */
export function normalizeStoryFallbackTitle(value?: string | null): string | undefined {
  if (value == null) return undefined;
  const normalized = Array.from(value.replace(/[\s\p{Cc}]+/gu, ' ').trim()).slice(0, 60).join('').trim();
  return normalized || undefined;
}

/** Give every Story title surface a nonblank, display-only fallback. */
export function displayStoryTitle(title?: string | null, fallback?: string | null): string {
  return title?.trim() || normalizeStoryFallbackTitle(fallback) || UNTITLED_STORY_TITLE;
}

/** "Bitsy's Bookshelf", or "Your Bookshelf" when the child's name is missing. */
export function bookshelfName(childName?: string): string {
  return childName ? `${childName}’s Bookshelf` : 'Your Bookshelf';
}

/** Reader bookshelf section heading: stories organized by the child they were recorded for. */
export function storiesForChild(childName?: string): string {
  return childName?.trim() ? `Stories for ${childName.trim()}` : 'Stories for this child';
}
