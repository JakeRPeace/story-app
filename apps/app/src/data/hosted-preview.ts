import Constants from 'expo-constants';
import { sampleClipByKey } from '@/fixtures/sample-media';
import type { StoryMedia } from './local-manifest-core';
import { STORY_MEDIA_MAX_SEGMENTS, STORY_MEDIA_TOO_LONG_MESSAGE, type StoryMediaSource } from './story-media';

const HOSTED_SAMPLE_MODULE = sampleClipByKey['sample-recording'];

/**
 * By default the hosted/Mux upload path is sample-clip only: camera recordings and device URIs never upload.
 * Fail closed — any non-bundled source throws, even in DEV. Camera recordings are accepted only
 * through assertHostedMediaSource when EXPO_PUBLIC_CAMERA_UPLOAD=on (see isCameraUploadEnabled).
 */
export function assertHostedSampleModule(source: unknown): asserts source is number {
  if (typeof source !== 'number' || source !== HOSTED_SAMPLE_MODULE) {
    throw new Error(__DEV__
      ? 'Hosted preview is sample-clip only. Choose “Use sample clip” for a synthetic hosted upload; camera recordings stay on this device and never go to Mux.'
      : 'Hosted preview accepts only the bundled sample clip for uploads.');
  }
}

/**
 * Camera upload flag: true only for a hosted preview with both providers selected AND
 * EXPO_PUBLIC_CAMERA_UPLOAD exactly `on`. Web cannot record, and its media reader stays sample-only.
 */
export function isCameraUploadEnabled(): boolean {
  return supabaseStoriesSelected && process.env.EXPO_PUBLIC_CAMERA_UPLOAD === 'on';
}

function isCameraSource(source: unknown): source is { kind: 'camera'; relativePaths: readonly string[] } {
  if (!source || typeof source !== 'object') return false;
  const { kind, relativePaths } = source as { kind?: unknown; relativePaths?: unknown };
  return kind === 'camera' && Array.isArray(relativePaths) && relativePaths.length >= 1 &&
    relativePaths.length <= STORY_MEDIA_MAX_SEGMENTS && relativePaths.every((path) => typeof path === 'string' && path.length > 0);
}

/** The bundled sample, or (flag on) well-formed camera segments. Everything else fails closed. */
export function assertHostedMediaSource(source: unknown): asserts source is StoryMediaSource {
  if (isCameraSource(source) && isCameraUploadEnabled()) return;
  assertHostedSampleModule(source);
}

export function hostedStoryMediaSource(media: StoryMedia): StoryMediaSource {
  if (isCameraUploadEnabled() && (media?.kind === 'file' || media?.kind === 'segments')) {
    const relativePaths = media.kind === 'file' ? [media.relativePath] : [...media.relativePaths];
    if (relativePaths.length > STORY_MEDIA_MAX_SEGMENTS) throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
    const source = { kind: 'camera' as const, relativePaths };
    assertHostedMediaSource(source);
    return source;
  }
  const source = media?.kind === 'sample' ? sampleClipByKey[media.sampleKey] : undefined;
  assertHostedSampleModule(source);
  return source;
}

/** app.config.ts enables hosted access for internal preview, TestFlight, and gate-open production builds. */
export function isHostedPreviewEnabled(): boolean {
  return (
    __DEV__ ||
    Constants.expoConfig?.extra?.familyStoryDevPreview === true ||
    Constants.expoConfig?.extra?.familyStoryHostedEnabled === true
  );
}

export const supabaseStoriesSelected = isHostedPreviewEnabled() &&
  process.env.EXPO_PUBLIC_STORY_REPOSITORY !== 'local' &&
  process.env.EXPO_PUBLIC_AUTH_PROVIDER !== 'local';
