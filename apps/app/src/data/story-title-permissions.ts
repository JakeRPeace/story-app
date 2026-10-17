/** The persisted Story fields needed to authorize a title edit. */
export type StoryTitleTarget = {
  id: string;
  readerId: string;
};

type StoryTitleViewer = {
  id: string;
  role: string;
};

/** Only the Reader who created a Story may edit its optional title. */
export function canEditStoryTitle(
  story: Pick<StoryTitleTarget, 'readerId'> | null | undefined,
  viewer: StoryTitleViewer | null | undefined,
): boolean {
  return !!story && !!viewer && viewer.role === 'reader' && !!viewer.id && story.readerId === viewer.id;
}
