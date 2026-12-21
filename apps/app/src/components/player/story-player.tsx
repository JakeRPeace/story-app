import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from 'react-native';

import {
  PlayerButton,
  PlayerButtonRow,
  PlayerLinkButton,
} from '@/components/player/player-buttons';
import { SourceLoadingStatus } from '@/components/player/source-loading-status';
import { consumeAutoplay, requestAutoplay } from '@/components/player/autoplay-intent';
import { safePlaybackErrorMessage } from '@/components/player/safe-playback-error-message';
import { createSignedPlaybackSession, type PlaybackRefreshReason } from '@/components/player/signed-playback';
import { usePlayableSources } from '@/components/player/use-playable-sources';
import { StoryNote } from '@/components/story-note';
import { ThemedText } from '@/components/themed-text';
import {
  attachHlsSource,
  hasMediaError,
  loadSourceAndPlay,
  playMedia,
  reloadMedia,
  restartMedia,
  setMediaFocusable,
  subscribeToMediaElement,
} from '@/components/player/media-element';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { reportClientFailure } from '@/data/client-failure-reporting';
import { type StorySummary } from '@/data/story-repository';
import { hapticLightImpact } from '@/lib/haptics';

/**
 * - ready: before the first play; shows the prominent Play action (nothing autoplays).
 * - playing: native controls own play/pause, seek, volume and full screen.
 * - ended: Up Next, or The End when this is the Bookshelf's final Story.
 * A playback error overrides all three.
 */
type Phase = 'ready' | 'playing' | 'ended';

/**
 * Story Player stage (PRD §9.16): a 16:9 area that always keeps its size, so
 * the Play, Up Next, The End and error states overlay the player instead of
 * shifting the page.
 */
export function StoryPlayer({ story, nextStory, bookshelfId, storyTime = false, showNote = true, isReloading = false, onRetryLoad }: { story: StorySummary; nextStory?: StorySummary; bookshelfId?: string; storyTime?: boolean; showNote?: boolean; isReloading?: boolean; onRetryLoad?: () => void }) {
  return (
    <View style={styles.content}>
      <StoryPlayerStage key={story.id} story={story} nextStory={nextStory} bookshelfId={bookshelfId} storyTime={storyTime} isReloading={isReloading} onRetryLoad={onRetryLoad} />
      {story.recoveryIncomplete && (
        <ThemedText type="small" style={styles.recoveryNotice}>Part of this Story couldn’t be recovered.</ThemedText>
      )}
      {showNote && <StoryNote story={story} />}
    </View>
  );
}

function StoryPlayerStage({ story, nextStory, bookshelfId, storyTime = false, isReloading = false, onRetryLoad }: { story: StorySummary; nextStory?: StorySummary; bookshelfId?: string; storyTime?: boolean; isReloading?: boolean; onRetryLoad?: () => void }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const playSpring = usePressSpring({ scaleTo: 0.96, translateY: 1 });
  const { playbackSource: initialSource, playbackExpiresAt, refreshPlayback } = story;
  const signingSession = useMemo(() => createSignedPlaybackSession({ playbackSource: initialSource, playbackExpiresAt, refreshPlayback }), [initialSource, playbackExpiresAt, refreshPlayback]);
  const [signed, setSigned] = useState<{ session: typeof signingSession; source: StorySummary['playbackSource'] }>();
  const [signing, setSigning] = useState(false);
  const [signingFailed, setSigningFailed] = useState(false);
  const errorRefreshAttempted = useRef(false);
  const playbackSource = signed?.session === signingSession ? signed.source : initialSource;
  const playbackSources = playbackSource === undefined
    ? []
    : Array.isArray(playbackSource) ? playbackSource : [playbackSource];
  const { sources: resolvedSources, failed: sourceResolutionFailed, pending: assetResolutionPending, retry: retrySources } = usePlayableSources(playbackSources);
  const sources = resolvedSources ?? [];
  const source = resolvedSources?.[0] ?? null;
  const player = useVideoPlayer(source);
  const viewRef = useRef<VideoView>(null);
  const segmentIndexRef = useRef(0);
  const isFullscreen = useRef(false);
  const sourceResolutionPending = assetResolutionPending || signing ||
    (!!refreshPlayback && phase !== 'playing' && signingSession.isExpired() && !signingFailed);
  // The element around the VideoView (a DOM node on web), for the media helpers.
  const [container, setContainer] = useState<ViewInstance | null>(null);
  // Set when starting playback is refused. Never logged or shown: no source,
  // URL or raw error message leaves this component (Freya's privacy rule).
  const [playRefused, setPlayRefused] = useState(false);
  const refreshSignedPlayback = useCallback(async (reason: PlaybackRefreshReason) => {
    errorRefreshAttempted.current = true;
    setSigning(true);
    setSigningFailed(false);
    try {
      const source = await signingSession.resolve(reason);
      // Keep the next segment selected when its previous URL expired between
      // segments. Errors and explicit retries restart at the first segment.
      if (reason !== 'expired') segmentIndexRef.current = 0;
      else {
        const segmentCount = Array.isArray(source) ? source.length : source === undefined ? 0 : 1;
        if (segmentIndexRef.current >= segmentCount) segmentIndexRef.current = 0;
      }
      setSigned({ session: signingSession, source });
      setPlayRefused(false);
      setPhase((current) => reason === 'expired' && current === 'ended' ? current : 'ready');
    } catch (error) {
      reportClientFailure({ source: 'story.media', phase: 'signPlayback', error });
      setSigningFailed(true);
    } finally {
      setSigning(false);
    }
  }, [signingSession]);

  // Read the current failure state on subscribe as well as on change, so an
  // error that happened before any listener attached (immediate 404/abort)
  // still shows the error card before the first tap. The server render and
  // hydration use `false`, so the card appears after hydration with no mismatch.
  const subscribeToLoad = useCallback(
    (onChange: () => void) => {
      const status = player.addListener('statusChange', onChange);
      const unsubscribeElement = subscribeToMediaElement(container, onChange);
      return () => {
        status.remove();
        unsubscribeElement();
      };
    },
    [player, container],
  );
  const loadFailed = useSyncExternalStore(
    subscribeToLoad,
    () => player.status === 'error' || hasMediaError(container),
    () => false,
  );

  const hasClip = playbackSources.length > 0;
  const failed = signingFailed || sourceResolutionFailed || (!sourceResolutionPending && (!hasClip || loadFailed || playRefused));
  // Native controls exist only while no card covers the player, so keyboard and
  // screen-reader users can't reach hidden controls behind Play/Up Next/The End/error.
  const showControls = phase === 'playing' && !failed;
  const videoLabel = `${story.title}, read by ${story.readerName}`;

  useEffect(() => {
    // Refresh an idle Player at expiry; active playback refreshes on the next
    // segment or a playback error, without interrupting a buffered segment.
    if (!refreshPlayback || phase === 'playing' || signingFailed) return;
    const expiresAt = signingSession.expiresAt();
    if (expiresAt === undefined) return;
    const timer = setTimeout(() => void refreshSignedPlayback('expired'), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [refreshPlayback, signingSession, signed, phase, signingFailed, refreshSignedPlayback]);

  useEffect(() => {
    if (!refreshPlayback || sourceResolutionPending || signingFailed || (!loadFailed && !playRefused) || errorRefreshAttempted.current) return;
    errorRefreshAttempted.current = true;
    void refreshSignedPlayback('error');
  }, [refreshPlayback, sourceResolutionPending, signingFailed, loadFailed, playRefused, refreshSignedPlayback]);

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying) setPhase('playing');
  });
  useEventListener(player, 'playToEnd', () => {
    if (segmentIndexRef.current + 1 < sources.length) {
      if (refreshPlayback && signingSession.isExpired()) {
        segmentIndexRef.current += 1;
        void refreshSignedPlayback('expired');
        return;
      }
      segmentIndexRef.current += 1;
      void loadSourceAndPlay(player, container, sources[segmentIndexRef.current]).catch((error) => { reportClientFailure({ source: 'story.media', phase: 'nextSegment', error }); setPlayRefused(true); });
      return;
    }
    setPhase('ended');
    // Bring the person back to Up Next / The End if they watched full screen.
    if (isFullscreen.current) viewRef.current?.exitFullscreen().catch(() => {});
  });

  useEffect(() => {
    setMediaFocusable(container, showControls);
  }, [container, showControls]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof source !== 'string') return;
    return attachHlsSource(container, source);
  }, [container, source, signed]);

  useEffect(() => {
    if (signed?.session !== signingSession || source === null) return;
    // Signing twice in one second can return the same URL. Reload even then,
    // so Try Again can recover a failed player with an unchanged source string.
    let active = true;
    void player.replaceAsync(source).catch((error) => { if (active) { reportClientFailure({ source: 'story.media', phase: 'replaceSource', error }); setPlayRefused(true); } });
    return () => { active = false; };
  }, [signed, signingSession, player, source]);

  const handlePlaybackRejection = useCallback((error: unknown) => {
    const name = error && typeof error === 'object' && 'name' in error ? error.name : undefined;
    if (name === 'AbortError') return;
    if (name === 'NotAllowedError') {
      setPlayRefused(false);
      setPhase('ready');
      return;
    }
    reportClientFailure({ source: 'story.media', phase: 'startPlayback', error });
    setPlayRefused(true);
  }, []);

  useEffect(() => {
    if (sourceResolutionFailed) {
      reportClientFailure({
        source: 'story.media',
        phase: 'source_resolve',
        code: 'source_resolution_failed',
        message: `story=${story.id}`,
      });
      if (__DEV__) console.warn(`[story-player] source resolve failed story=${story.id}`);
    }
  }, [sourceResolutionFailed, story.id]);

  // Start right away only when the person tapped "Play Next Story" on the previous Story.
  useEffect(() => {
    if (hasClip && !sourceResolutionPending && container && consumeAutoplay(story.id)) {
      playMedia(player, container).catch(handlePlaybackRejection);
    }
  }, [player, hasClip, sourceResolutionPending, container, story.id, handlePlaybackRejection]);

  // Classify rejections by name only; nothing is logged or rethrown.
  const play = () => {
    hapticLightImpact();
    errorRefreshAttempted.current = false;
    if (refreshPlayback && signingSession.isExpired()) {
      void refreshSignedPlayback('expired');
      return;
    }
    setPhase('playing');
    const selectedSource = sources[segmentIndexRef.current];
    if (segmentIndexRef.current > 0 && selectedSource !== undefined) {
      loadSourceAndPlay(player, container, selectedSource).catch(handlePlaybackRejection);
    } else {
      playMedia(player, container).catch(handlePlaybackRejection);
    }
  };
  const watchAgain = () => {
    hapticLightImpact();
    errorRefreshAttempted.current = false;
    segmentIndexRef.current = 0;
    if (refreshPlayback && signingSession.isExpired()) {
      void refreshSignedPlayback('expired');
      return;
    }
    setPhase('playing');
    if (sources.length > 1) {
      loadSourceAndPlay(player, container, source).catch(handlePlaybackRejection);
    } else {
      restartMedia(player, container).catch(handlePlaybackRejection);
    }
  };
  const tryAgain = () => {
    if (!hasClip) return;
    errorRefreshAttempted.current = false;
    if (refreshPlayback) {
      void refreshSignedPlayback('retry');
      return;
    }
    if (sourceResolutionFailed) {
      segmentIndexRef.current = 0;
      setPhase('ready');
      setPlayRefused(false);
      retrySources();
      return;
    }
    if (sourceResolutionPending || source === null) return;
    segmentIndexRef.current = 0;
    setPhase('playing');
    setPlayRefused(false);
    reloadMedia(player, container, source).catch(handlePlaybackRejection);
  };

  return (
    <View style={styles.stage}>
      <StoryPlaybackErrorListener player={player} storyId={story.id} />
      {/*
        expo-video's web <video> drops accessibility props, so on web the name
        sits on a labelled group around it; native keeps it on the VideoView.
      */}
      <View
        ref={setContainer}
        style={styles.videoFrame}
        {...(Platform.OS === 'web' ? { role: 'group' as const, 'aria-label': videoLabel } : null)}>
        <VideoView
          ref={viewRef}
          player={player}
          // Explicit 100% size: absoluteFill doesn't stretch the web <video>,
          // which then renders at the clip's 1280x720 and gets clipped.
          style={styles.video}
          nativeControls={showControls}
          fullscreenOptions={{ enable: true }}
          contentFit="contain"
          playsInline
          accessibilityLabel={Platform.OS === 'web' ? undefined : videoLabel}
          onFullscreenEnter={() => {
            isFullscreen.current = true;
          }}
          onFullscreenExit={() => {
            isFullscreen.current = false;
          }}
        />
      </View>

      {failed ? (
        <Overlay>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle} accessibilityRole="header">
              We couldn’t play this Story right now.
            </Text>
            {!hasClip && (
              <>
                <Text style={styles.errorBody}>This Story may still be getting ready. Try again in a moment.</Text>
                {onRetryLoad && <PlayerButtonRow center>
                  <PlayerButton label="Try Again" variant="onMediaPrimary" testID="story-player-no-clip-retry" disabled={isReloading} accessibilityState={{ disabled: isReloading, busy: isReloading }} onPress={onRetryLoad} />
                </PlayerButtonRow>}
              </>
            )}
            {hasClip && (
              <>
                <Text style={styles.errorBody}>Check your connection and try again.</Text>
                <PlayerButtonRow center>
                  <PlayerButton label="Try Again" variant="onMediaPrimary" onPress={tryAgain} />
                </PlayerButtonRow>
              </>
            )}
          </View>
        </Overlay>
      ) : sourceResolutionPending ? (
        <SourceLoadingStatus label="Loading Story…" />
      ) : phase === 'ready' ? (
        <Pressable
          style={({ pressed }) => [styles.playScrim, pressed && styles.pressed]}
          onPress={play}
          onPressIn={playSpring.onPressIn}
          onPressOut={playSpring.onPressOut}
          accessibilityRole="button"
          accessibilityLabel={`Play ${story.title}, read by ${story.readerName}`}>
          <MotionView style={[styles.playPill, playSpring.animatedStyle]}>
            <View style={styles.playCircle}>
              <View style={styles.playTriangle} />
            </View>
            <Text style={styles.playLabel} maxFontSizeMultiplier={1.4}>Play Story</Text>
          </MotionView>
        </Pressable>
      ) : phase === 'ended' ? (
        <Overlay>
          {nextStory ? (
            <StoryReveal key="up-next" distance={12} scaleFrom={0.96} duration={360} style={styles.endBookplate}>
              <Text style={styles.eyebrow} accessibilityRole="header">
                Up Next
              </Text>
              <Text style={styles.overlayTitle} numberOfLines={2}>
                {nextStory.title}
              </Text>
              <Text style={styles.overlayBody}>{`Read by ${nextStory.readerName}`}</Text>
              <PlayerButtonRow center>
                <PlayerLinkButton
                  href={{ pathname: '/story/[id]', params: { id: nextStory.id, bookshelfId, ...(storyTime ? { storyTime: '1' } : {}) } }}
                  replace
                  onPress={() => {
                    hapticLightImpact();
                    requestAutoplay(nextStory.id);
                  }}
                  label="Play Next Story"
                  accessibilityLabel={`Play Next Story: ${nextStory.title}, read by ${nextStory.readerName}`}
                  variant="onMediaPrimary"
                />
                <BackToBookshelf bookshelfId={bookshelfId} />
              </PlayerButtonRow>
            </StoryReveal>
          ) : (
            <StoryReveal key="the-end" distance={12} scaleFrom={0.96} duration={360} style={styles.endBookplate}>
              <Text style={styles.theEnd} accessibilityRole="header" accessibilityLabel="The End">
                The End ❤️
              </Text>
              <GardenArtwork variant="laurel" style={styles.laurel} />
              <PlayerButtonRow center>
                <PlayerButton label="Watch Again" variant="onMediaPrimary" onPress={watchAgain} />
                <BackToBookshelf bookshelfId={bookshelfId} />
              </PlayerButtonRow>
            </StoryReveal>
          )}
        </Overlay>
      ) : null}
    </View>
  );
}

function StoryPlaybackErrorListener({ player, storyId }: { player: VideoPlayer; storyId: string }) {
  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'error') {
      const message = safePlaybackErrorMessage(error?.message);
      reportClientFailure({
        source: 'story.media',
        phase: 'playback',
        message: `story=${storyId} message=${message}`,
      });
      if (__DEV__) console.warn(`[story-player] playback error story=${storyId} message=${message}`);
    }
  });
  return null;
}

function BackToBookshelf({ bookshelfId }: { bookshelfId?: string }) {
  return (
    <PlayerLinkButton
      href={bookshelfId ? { pathname: '/bookshelf/[id]', params: { id: bookshelfId } } : '/'}
      dismissTo
      label="Back to Bookshelf"
      testID="back-to-bookshelf"
      variant="onMediaSecondary"
    />
  );
}

/** Warm vellum overlay over the twilight player; scrolls instead of clipping if text is enlarged. */
function Overlay({ children }: { children: ReactNode }) {
  return (
    <View style={styles.scrim}>
      <ScrollView style={styles.overlayScroll} contentContainerStyle={styles.overlayContent}>{children}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  recoveryNotice: {
    color: Palette.errorInk,
  },
  content: {
    gap: SpacingScale.md,
  },
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(249, 245, 236, 0.14)',
    backgroundColor: Palette.playerChrome,
    ...Shadows?.floating,
  },
  videoFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  endBookplate: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: SpacingScale.xs + 2,
    paddingVertical: SpacingScale.lg,
    paddingHorizontal: SpacingScale.xl,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    backgroundColor: 'rgba(250, 245, 234, 0.96)',
    ...Shadows?.floating,
  },
  laurel: {
    width: 112,
    height: 28,
    marginBottom: SpacingScale.xs,
  },
  errorCard: {
    width: '100%',
    backgroundColor: Palette.errorTint,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.errorInk,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    gap: SpacingScale.xs,
    alignSelf: 'stretch',
    maxWidth: 480,
  },
  errorTitle: {
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.inkStrong,
    textAlign: 'center',
  },
  errorBody: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.ink,
    textAlign: 'center',
  },
  scrim: {
    borderRadius: Radii.xl,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(43, 38, 32, 0.72)',
  },
  overlayScroll: {
    flex: 1,
  },
  overlayContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
  },
  eyebrow: {
    color: Palette.chestnut,
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: FontFamily.bodyBold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  overlayTitle: {
    color: Palette.leaf,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FontFamily.displaySemiBold,
    textAlign: 'center',
  },
  overlayBody: {
    color: Palette.muted,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FontFamily.bodyItalic,
    textAlign: 'center',
    marginBottom: SpacingScale.xs,
  },
  theEnd: {
    color: Palette.leaf,
    fontSize: 38,
    lineHeight: 46,
    fontFamily: FontFamily.displaySemiBold,
    textAlign: 'center',
  },
  playScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    padding: SpacingScale.md,
  },
  // One control anchored bottom-left so the poster's title stays readable.
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
    minHeight: SpacingScale.touchTarget,
    paddingVertical: SpacingScale.xs,
    paddingLeft: SpacingScale.xs,
    paddingRight: SpacingScale.lg,
    borderRadius: Radii.pill,
    backgroundColor: Palette.playerPanel,
    borderWidth: 1,
    borderColor: 'rgba(249, 245, 236, 0.22)',
  },
  playCircle: {
    width: 38,
    height: 38,
    borderRadius: Radii.pill,
    backgroundColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playTriangle: {
    width: 0,
    height: 0,
    marginLeft: 4,
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderLeftWidth: 13,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: Palette.moss,
  },
  playLabel: {
    color: Palette.card,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FontFamily.bodySemiBold,
  },
  pressed: {
    opacity: 0.85,
  },
});
