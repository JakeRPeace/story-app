import { useColorScheme as useRNColorScheme } from 'react-native';

import { useIsHydrated } from '@/hooks/use-is-hydrated';

/**
 * To support static rendering, this value needs to be re-calculated on the client side for web
 */
export function useColorScheme() {
  const hydrated = useIsHydrated();
  const colorScheme = useRNColorScheme();

  return hydrated ? colorScheme : 'light';
}
