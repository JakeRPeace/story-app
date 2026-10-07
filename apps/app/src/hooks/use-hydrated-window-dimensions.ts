import { useWindowDimensions, type ScaledSize } from 'react-native';

import { useIsHydrated } from '@/hooks/use-is-hydrated';

/**
 * Window dimensions that are safe to use for layout during web hydration.
 *
 * The web server render has no window (react-native-web reports 0x0), so web
 * returns undefined until hydration completes; callers render a sensible default
 * layout first. Native returns the real dimensions immediately.
 */
export function useHydratedWindowDimensions(): ScaledSize | undefined {
  const dimensions = useWindowDimensions();
  const hydrated = useIsHydrated();

  return hydrated ? dimensions : undefined;
}
