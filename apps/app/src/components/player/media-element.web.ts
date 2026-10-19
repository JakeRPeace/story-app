/**
 * Web versions of the Story Player media helpers (see media-element.ts).
 *
 * expo-video's web player only learns about errors once its listeners are on
 * the <video>, but the server-rendered <video> starts loading before that, so
 * an immediate 404 or abort can be missed. Its play() also drops the promise
 * from HTMLMediaElement.play(), so a rejection ("no supported sources") is
 * uncaught. These helpers read and drive the <video> inside the player's
 * container directly so both cases reach the Player's error state.
 */
import type { VideoPlayer, VideoSource } from 'expo-video';

const LOAD_EVENTS = ['error', 'emptied', 'loadstart', 'loadeddata', 'canplay'] as const;
const NETWORK_NO_SOURCE = 3;

function videoIn(container: unknown): HTMLVideoElement | null {
  return typeof HTMLElement !== 'undefined' && container instanceof HTMLElement
    ? container.querySelector('video')
    : null;
}

export function hasMediaError(container: unknown): boolean {
  const video = videoIn(container);
  return (
    !!video &&
    (video.dataset.hlsError === 'true' || video.error !== null ||
      (video.networkState === NETWORK_NO_SOURCE && video.hasAttribute('src')))
  );
}

/** Attach hls.js on MSE browsers; Safari can keep using its native HLS path. */
export function attachHlsSource(container: unknown, source: unknown): () => void {
  const video = videoIn(container);
  if (typeof window === 'undefined' || !video || typeof source !== 'string' ||
    !source.split('?', 1)[0].toLowerCase().endsWith('.m3u8')) return () => {};

  let active = true;
  let destroy: (() => void) | undefined;
  void import('hls.js').then(({ default: Hls }) => {
    if (!active || !video.isConnected) return;
    // Safari's ManagedMediaSource implementation currently provides the best
    // native HLS path; on Chromium/Firefox, prefer hls.js MSE support.
    if (('ManagedMediaSource' in window && video.canPlayType('application/vnd.apple.mpegurl')) ||
      !Hls.isSupported()) return;
    const hls = new Hls();
    hls.on(Hls.Events.MANIFEST_PARSED, () => { delete video.dataset.hlsError; });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        video.dataset.hlsError = 'true';
        video.dispatchEvent(new Event('error'));
      }
    });
    // Attach before loading so hls.js owns the media source instead of the
    // browser's native .m3u8 handling.
    hls.attachMedia(video);
    hls.loadSource(source);
    destroy = () => hls.destroy();
  }).catch(() => {
    // The regular media error state handles an unavailable HLS runtime.
  });

  return () => {
    active = false;
    delete video.dataset.hlsError;
    destroy?.();
  };
}

export function subscribeToMediaElement(container: unknown, onChange: () => void): () => void {
  const video = videoIn(container);
  if (!video) return () => {};
  LOAD_EVENTS.forEach((type) => video.addEventListener(type, onChange));
  return () => LOAD_EVENTS.forEach((type) => video.removeEventListener(type, onChange));
}

/**
 * Firefox keeps a <video> in the Tab order even without controls, so while a
 * card covers it the element is taken out explicitly (Chromium already skips it).
 */
export function setMediaFocusable(container: unknown, focusable: boolean): void {
  const video = videoIn(container);
  if (!video) return;
  if (focusable) video.removeAttribute('tabindex');
  else video.setAttribute('tabindex', '-1');
}

export function playMedia(player: VideoPlayer, container: unknown): Promise<void> {
  const video = videoIn(container);
  if (!video) {
    player.play();
    return Promise.resolve();
  }
  // The player follows the element's play/pause events, so its state stays in sync.
  return video.play();
}

export function restartMedia(player: VideoPlayer, container: unknown): Promise<void> {
  const video = videoIn(container);
  if (!video) {
    player.replay();
    return Promise.resolve();
  }
  video.currentTime = 0;
  return video.play();
}

export function reloadMedia(
  player: VideoPlayer,
  container: unknown,
  source: VideoSource,
): Promise<void> {
  const video = videoIn(container);
  if (!video) return player.replaceAsync(source).then(() => player.play());
  video.load();
  return video.play();
}
