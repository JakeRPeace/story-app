/**
 * Local demo tools (DevLogin, sample clip) for Expo Go (__DEV__) and the
 * Playwright local web export (EXPO_PUBLIC_AUTH_PROVIDER=local).
 *
 * Hosted production/preview builds set AUTH_PROVIDER=supabase, so these stay
 * stripped without relying on `expo export --dev` (SDK 58 hashes async chunks
 * with an empty content digest in --dev, so same-basename routes overwrite).
 */
export const localDevToolsEnabled =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local';
