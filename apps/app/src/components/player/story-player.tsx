import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  BackToBookshelf,
  PlayerButton,
  PlayerButtonRow,
  PlayerLinkButton,
} from '@/components/player/player-buttons';
import { consumeAutoplay, requestAutoplay } from '@/components/player/autoplay-intent';
import {
  hasMediaError,
  playMedia,
  reloadMedia,
  restartMedia,
  setMediaFocusable,
  subscribeToMediaElement,
} from '@/components/player/media-element';
import { Spacing } from '@/constants/theme';
import { type StorySummary } from '@/data/story-repository';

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
export function StoryPlayer({ story, nextStory }: { story: StorySummary; nextStory?: StorySummary }) {
  const source = story.playbackSource ?? null;
  const player = useVideoPlayer(source);
  const viewRef = useRef<VideoView>(null);
  const isFullscreen = useRef(false);
  const [phase, setPhase] = useState<Phase>('ready');
  // The element around the VideoView (a DOM node on web), for the media helpers.
  const [container, setContainer] = useState<View | null>(null);
  // Set when starting playback is refused. Never logged or shown: no source,
  // URL or raw error message leaves this component (Freya's privacy rule).
  const [playRefused, setPlayRefused] = useState(false);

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

  const hasClip = source !== null;
  const failed = !hasClip || loadFailed || playRefused;
  // Native controls exist only while no card covers the player, so keyboard and
  // screen-reader users can't reach hidden controls behind Play/Up Next/The End/error.
  const showControls = phase === 'playing' && !failed;
  const videoLabel = `${story.title}, read by ${story.readerName}`;

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying) setPhase('playing');
  });
  useEventListener(player, 'playToEnd', () => {
    setPhase('ended');
    // Bring the person back to Up Next / The End if they watched full screen.
    if (isFullscreen.current) viewRef.current?.exitFullscreen().catch(() => {});
  });

  useEffect(() => {
    setMediaFocusable(container, showControls);
  }, [container, showControls]);

  // Start right away only when the person tapped "Play Next Story" on the previous Story.
  useEffect(() => {
    if (hasClip && container && consumeAutoplay(story.id)) {
      playMedia(player, container).catch(() => setPlayRefused(true));
    }
  }, [player, hasClip, container, story.id]);

  // Rejections only set the error state; nothing is logged or rethrown.
  const play = () => {
    setPhase('playing');
    playMedia(player, container).catch(() => setPlayRefused(true));
  };
  const watchAgain = () => {
    setPhase('playing');
    restartMedia(player, container).catch(() => setPlayRefused(true));
  };
  const tryAgain = () => {
    if (!hasClip) return;
    setPhase('playing');
    setPlayRefused(false);
    reloadMedia(player, container, source).catch(() => setPlayRefused(true));
  };

  return (
    <View style={styles.stage}>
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
          <Text style={styles.overlayTitle} accessibilityRole="header">
            We couldn&apos;t play this Story right now.
          </Text>
          {hasClip ? (
            <>
              <Text style={styles.overlayBody}>Check your connection and try again.</Text>
              <PlayerButtonRow center>
                <PlayerButton label="Try Again" variant="onMediaPrimary" onPress={tryAgain} />
              </PlayerButtonRow>
            </>
          ) : (
            // No clip: nothing to retry, so no retry hint (Garnet); offer the way back instead.
            <View style={styles.noClipActions}>
              <PlayerButtonRow center>
                <BackToBookshelf variant="onMediaPrimary" />
              </PlayerButtonRow>
            </View>
          )}
        </Overlay>
      ) : phase === 'ready' ? (
        <Pressable
          style={({ pressed }) => [styles.playScrim, pressed && styles.pressed]}
          onPress={play}
          accessibilityRole="button"
          accessibilityLabel={`Play ${story.title}, read by ${story.readerName}`}>
          <View style={styles.playCircle}>
            <View style={styles.playTriangle} />
          </View>
          <Text style={styles.playLabel}>Play Story</Text>
        </Pressable>
      ) : phase === 'ended' ? (
        <Overlay>
          {nextStory ? (
            <>
              <Text style={styles.eyebrow} accessibilityRole="header">
                Up Next
              </Text>
              <Text style={styles.overlayTitle} numberOfLines={2}>
                {nextStory.title}
              </Text>
              <Text style={styles.overlayBody}>{`Read by ${nextStory.readerName}`}</Text>
              <PlayerButtonRow center>
                <PlayerLinkButton
                  href={{ pathname: '/story/[id]', params: { id: nextStory.id } }}
                  replace
                  onPress={() => requestAutoplay(nextStory.id)}
                  label="Play Next Story"
                  accessibilityLabel={`Play Next Story: ${nextStory.title}, read by ${nextStory.readerName}`}
                  variant="onMediaPrimary"
                />
                <BackToBookshelf variant="onMediaSecondary" />
              </PlayerButtonRow>
            </>
          ) : (
            <>
              <Text style={styles.theEnd} accessibilityRole="header" accessibilityLabel="The End">
                The End ❤️
              </Text>
              <PlayerButtonRow center>
                <PlayerButton label="Watch Again" variant="onMediaPrimary" onPress={watchAgain} />
                <BackToBookshelf variant="onMediaSecondary" />
              </PlayerButtonRow>
            </>
          )}
        </Overlay>
      ) : null}
    </View>
  );
}

/** Dark scrim over the player; scrolls instead of clipping if text is enlarged. */
function Overlay({ children }: { children: ReactNode }) {
  return (
    <View style={styles.scrim}>
      <ScrollView contentContainerStyle={styles.overlayContent}>{children}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Spacing.three,
    overflow: 'hidden',
    backgroundColor: '#000000',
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
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
  },
  overlayContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.one,
    padding: Spacing.three,
  },
  eyebrow: {
    color: '#FFFFFF',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: 700,
    letterSpacing: 1,
    textTransform: 'uppercase',
    opacity: 0.85,
  },
  overlayTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: 700,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  noClipActions: {
    marginTop: Spacing.two,
  },
  overlayBody: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
    textAlign: 'center',
    marginBottom: Spacing.two,
  },
  theEnd: {
    color: '#FFFFFF',
    fontSize: 24,
    lineHeight: 32,
    fontWeight: 700,
    marginBottom: Spacing.two,
  },
  playScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  playCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playTriangle: {
    width: 0,
    height: 0,
    marginLeft: 6,
    borderTopWidth: 14,
    borderBottomWidth: 14,
    borderLeftWidth: 22,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#1B1B1F',
  },
  playLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 700,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.three,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.8,
  },
});
