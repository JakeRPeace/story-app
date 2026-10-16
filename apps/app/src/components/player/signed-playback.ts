import type { StorySummary } from '@/data/story-repository';

export type PlaybackRefreshReason = 'expired' | 'error' | 'retry';

/** In-memory only. Concurrent expiry/error/retry requests share one signing call. */
export function createSignedPlaybackSession(story: Pick<StorySummary, 'playbackSource' | 'playbackExpiresAt' | 'refreshPlayback'>, now = Date.now) {
  let source = story.playbackSource;
  let expiresAt = story.playbackExpiresAt;
  let pending: Promise<typeof source> | undefined;
  const isExpired = () => expiresAt !== undefined && expiresAt <= now();
  return {
    isExpired,
    expiresAt: () => expiresAt,
    async resolve(reason: PlaybackRefreshReason) {
      if (!story.refreshPlayback || (reason === 'expired' && !isExpired())) return source;
      if (!pending) {
        pending = story.refreshPlayback().then((signed) => {
          if (!Number.isFinite(signed.expiresAt) || signed.expiresAt <= now()) throw new Error('Could not open this Story media');
          source = signed.source;
          expiresAt = signed.expiresAt;
          return source;
        }).finally(() => { pending = undefined; });
      }
      return pending;
    },
  };
}
