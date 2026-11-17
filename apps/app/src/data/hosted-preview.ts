import Constants from 'expo-constants';
import { sampleClipByKey } from '@/fixtures/sample-media';
import type { StoryMedia } from './local-manifest-core';

const HOSTED_SAMPLE_MODULE = sampleClipByKey['sample-recording'];

/**
 * Hosted/Mux upload path is sample-clip only: camera recordings and device URIs never upload.
 * Fail closed — any non-bundled source throws, even in DEV.
 */
export function assertHostedSampleModule(source: unknown): asserts source is number {
  if (typeof source !== 'number' || source !== HOSTED_SAMPLE_MODULE) {
    throw new Error(__DEV__
      ? 'Hosted preview is sample-clip only. Choose “Use sample clip” for a synthetic hosted upload; camera recordings stay on this device and never go to Mux.'
      : 'Hosted preview accepts only the bundled sample clip for uploads.');
  }
}

export function hostedStoryMediaSource(media: StoryMedia): number {
  const source = media?.kind === 'sample' ? sampleClipByKey[media.sampleKey] : undefined;
  assertHostedSampleModule(source);
  return source;
}

/** app.config.ts sets the marker only for the internal EAS preview profile. */
export function isHostedPreviewEnabled(): boolean {
  return __DEV__ || Constants.expoConfig?.extra?.familyStoryDevPreview === true;
}

export const supabaseStoriesSelected = isHostedPreviewEnabled() &&
  process.env.EXPO_PUBLIC_STORY_REPOSITORY === 'supabase' &&
  process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'supabase';
