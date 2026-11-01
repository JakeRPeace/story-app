/** Persisted Story fields used by Reader-owned detail edits. */
export type StoryDetailsTarget = {
  id: string;
  readerId: string;
};

/** Kept as the title-specific name for existing repository callers. */
export type StoryTitleTarget = StoryDetailsTarget;

type StoryTitleViewer = {
  id: string;
  role: string;
};

/** Only the Reader who created a Story may edit its details. */
export function canEditStoryDetails(
  story: Pick<StoryDetailsTarget, 'readerId'> | null | undefined,
  viewer: StoryTitleViewer | null | undefined,
): boolean {
  return !!story && !!viewer && (viewer.role === 'reader' || viewer.role === 'parent') && !!viewer.id && story.readerId === viewer.id;
}

/** Only the Reader who created a Story may edit its optional title. */
export function canEditStoryTitle(
  story: Pick<StoryTitleTarget, 'readerId'> | null | undefined,
  viewer: StoryTitleViewer | null | undefined,
): boolean {
  return canEditStoryDetails(story, viewer);
}

/** Delete is available only to the creator, even when their shelf role is Parent. */
export function canDeleteStory(
  story: Pick<StoryDetailsTarget, 'readerId'> | null | undefined,
  viewer: StoryTitleViewer | null | undefined,
): boolean {
  return canEditStoryDetails(story, viewer);
}

/** A hosted Parent may unlink another creator’s Story from this Bookshelf. */
export function canUnlinkStoryFromBookshelf(
  story: Pick<StoryDetailsTarget, 'readerId'> | null | undefined,
  viewer: StoryTitleViewer | null | undefined,
  hosted: boolean,
): boolean {
  return hosted && viewer?.role === 'parent' && !!story && !canDeleteStory(story, viewer);
}
