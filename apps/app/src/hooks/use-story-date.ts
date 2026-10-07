import { Platform } from 'react-native';

import { formatStoryDate } from '@/data/story-repository';
import { useIsHydrated } from '@/hooks/use-is-hydrated';

/**
 * A Story date in the device's local time zone.
 *
 * Web pages are rendered on the server first, where the viewer's time zone is
 * unknown, so web renders the UTC date until hydration completes, then the
 * local date. Native has no server render and formats in local time immediately.
 */
export function useStoryDate(isoDate: string): string {
  const hydrated = useIsHydrated();
  const useUtc = Platform.OS === 'web' && !hydrated;
  return formatStoryDate(isoDate, useUtc ? 'UTC' : undefined);
}
