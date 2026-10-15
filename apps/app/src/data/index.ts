import { useLocalStories } from './local-story-repository';

/** The seam to swap for a backend repository later. */
export { localStoryRepository as storyRepository } from './local-story-repository';

export function useStoryRepository() {
  return useLocalStories().repository;
}
