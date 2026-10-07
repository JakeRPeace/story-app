import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * False while rendering on the server and while hydrating server-rendered web
 * content; true afterwards and always true on native (no hydration there).
 *
 * Uses useSyncExternalStore's server snapshot instead of setState in an effect,
 * so there is no extra cascading render and server and client markup match.
 * https://react.dev/reference/react/useSyncExternalStore#adding-support-for-server-rendering
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
