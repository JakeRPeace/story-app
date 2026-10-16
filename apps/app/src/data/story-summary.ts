export const UNTITLED_STORY_TITLE = 'Untitled Story';
export const PERSONAL_STORY_FALLBACK_TITLE = UNTITLED_STORY_TITLE;
/** Used when a Reader's name is missing, e.g. "Read by someone special". */
export const READER_FALLBACK_NAME = 'someone special';

/** Give every Story title surface a nonblank, display-only fallback. */
export function displayStoryTitle(title?: string | null, fallback?: string | null): string {
  const displayValue = title === undefined || title === null ? fallback : title;
  return displayValue?.trim() || UNTITLED_STORY_TITLE;
}

/** "Bitsy's Bookshelf", or "Your Bookshelf" when the child's name is missing. */
export function bookshelfName(childName?: string): string {
  return childName ? `${childName}'s Bookshelf` : 'Your Bookshelf';
}
