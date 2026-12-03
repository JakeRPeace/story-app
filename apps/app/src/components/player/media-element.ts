/**
 * Platform helpers for the Story Player's media. Native (this file): the
 * VideoPlayer reports every failure through its status, and play() never
 * throws, so these are thin wrappers. Web: see media-element.web.ts.
 */
import type { VideoPlayer, VideoSource } from 'expo-video';

/** True when the platform media element has already failed to load. */
export function hasMediaError(_container: unknown): boolean {
  return false;
}

/** HLS.js attachment is a web-only enhancement. */
export function attachHlsSource(_container: unknown, _source: unknown): () => void {
  return () => {};
}

/** Calls onChange when the platform media element's load state changes. */
export function subscribeToMediaElement(_container: unknown, _onChange: () => void): () => void {
  return () => {};
}

/** Keeps the media element out of the Tab order while a card covers it. */
export function setMediaFocusable(_container: unknown, _focusable: boolean): void {}

/** Starts playback; rejects instead of throwing if the platform refuses. */
export function playMedia(player: VideoPlayer, _container: unknown): Promise<void> {
  try {
    player.play();
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Seeks to the start and plays (Watch Again). */
export function restartMedia(player: VideoPlayer, _container: unknown): Promise<void> {
  try {
    player.replay();
    player.play();
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Reloads the source after a failure, then plays. */
export async function reloadMedia(
  player: VideoPlayer,
  _container: unknown,
  source: VideoSource,
): Promise<void> {
  await player.replaceAsync(source);
  player.play();
}

/**
 * Loads another segment of a multi-segment Story and plays it. Segments are separate sources
 * (MP4 or HLS URLs); the native player swaps them through replaceAsync.
 */
export async function loadSourceAndPlay(
  player: VideoPlayer,
  _container: unknown,
  source: VideoSource,
): Promise<void> {
  await player.replaceAsync(source);
  player.play();
}
