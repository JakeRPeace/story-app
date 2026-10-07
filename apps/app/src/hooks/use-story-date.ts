import { formatStoryDate } from '@/data/story-repository';
import { useIsHydrated } from '@/hooks/use-is-hydrated';

/**
 * A Story date in the device's local time zone, or undefined while web content
 * is server-rendered or hydrating (the viewer's time zone is unknown on the
 * server). Native never hydrates, so it gets the local date immediately.
 * Render it with StoryDate, which reserves the space until the date is known.
 */
export function useStoryDate(isoDate: string): string | undefined {
  const hydrated = useIsHydrated();
  return hydrated ? formatStoryDate(isoDate) : undefined;
}
