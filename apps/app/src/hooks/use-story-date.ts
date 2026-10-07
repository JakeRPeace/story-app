import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { formatStoryDate } from '@/data/story-repository';

/**
 * A Story date in the device's local time zone.
 *
 * Web pages are rendered on the server first, where the viewer's time zone is
 * unknown. To keep hydration consistent, web renders the UTC date on the server
 * and during hydration, then switches to the local date after mount. Native has
 * no server render and formats in local time immediately.
 */
export function useStoryDate(isoDate: string): string {
  const [date, setDate] = useState(() =>
    Platform.OS === 'web' ? formatStoryDate(isoDate, 'UTC') : formatStoryDate(isoDate),
  );

  useEffect(() => {
    setDate(formatStoryDate(isoDate));
  }, [isoDate]);

  return date;
}
