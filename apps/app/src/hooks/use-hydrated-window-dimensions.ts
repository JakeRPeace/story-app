import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions, type ScaledSize } from 'react-native';

/**
 * Window dimensions that are safe to use for layout during web hydration.
 *
 * The web server render has no window (react-native-web reports 0x0), so web
 * returns undefined until after mount; callers render a sensible default
 * layout first. Native returns the real dimensions immediately.
 */
export function useHydratedWindowDimensions(): ScaledSize | undefined {
  const dimensions = useWindowDimensions();
  const [mounted, setMounted] = useState(Platform.OS !== 'web');

  useEffect(() => {
    setMounted(true);
  }, []);

  return mounted ? dimensions : undefined;
}
