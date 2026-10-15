export const PERSONAL_STORY_FALLBACK_TITLE = 'A Personal Story';
/** Used when a Reader's name is missing, e.g. "Read by someone special". */
export const READER_FALLBACK_NAME = 'someone special';

/** "Bitsy's Bookshelf", or "Your Bookshelf" when the child's name is missing. */
export function bookshelfName(childName?: string): string {
  return childName ? `${childName}'s Bookshelf` : 'Your Bookshelf';
}
