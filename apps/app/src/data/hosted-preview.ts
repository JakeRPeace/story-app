import Constants from 'expo-constants';

/** app.config.ts sets the marker only for the internal EAS preview profile. */
export function isHostedPreviewEnabled(): boolean {
  return __DEV__ || Constants.expoConfig?.extra?.familyStoryDevPreview === true;
}

export const supabaseStoriesSelected = isHostedPreviewEnabled() &&
  process.env.EXPO_PUBLIC_STORY_REPOSITORY === 'supabase' &&
  process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'supabase';
