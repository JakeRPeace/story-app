import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRef } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SourceLoadingStatus } from '@/components/player/source-loading-status';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { normalizeStoryTitleInput, STORY_NOTE_MAX_LENGTH, STORY_TITLE_MAX_LENGTH } from '@/data';
import type { StorySummary } from '@/data/story-repository';
import { usePlayableSources } from '@/components/player/use-playable-sources';

/** A paused preview with a saved draft title and an optional family note kept in memory until Finish. */
export function DraftReview({ source, listenerName, title, onChangeTitle, note, onChangeNote, busy }: {
  source: StorySummary['playbackSource'];
  listenerName?: string;
  title: string;
  onChangeTitle(title: string): void;
  note: string;
  onChangeNote(note: string): void;
  busy: boolean;
}) {
  const playbackSources = source === undefined ? [] : Array.isArray(source) ? source : [source];
  const { sources: resolvedSources, failed: sourceResolutionFailed, pending: sourceResolutionPending } = usePlayableSources(playbackSources);
  const sources = resolvedSources ?? [];
  const player = useVideoPlayer(resolvedSources?.[0] ?? null);
  const segmentIndexRef = useRef(0);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEventListener(player, 'playToEnd', () => {
    if (segmentIndexRef.current + 1 >= sources.length) return;
    segmentIndexRef.current += 1;
    void player.replaceAsync(sources[segmentIndexRef.current]).then(() => player.play()).catch(() => {});
  });
  const input = useRef<TextInputInstance>(null);
  const label = `Note to ${listenerName?.trim() || 'your listener'}`;
  const hint = 'Anyone who can watch this Story on this Bookshelf will see this note.';
  const titleLength = Array.from(title).length;
  const noteLength = Array.from(note).length;
  const videoLabel = 'Review your recorded Story';
  const showPlaybackError = sourceResolutionFailed || (!sourceResolutionPending && (source === undefined || status === 'error'));

  return (
    <View style={styles.content}>
      {__DEV__ ? <DraftPlaybackErrorListener player={player} /> : null}
      <View
        style={styles.preview}
        {...(Platform.OS === 'web' ? { role: 'group' as const, 'aria-label': videoLabel } : null)}>
        <VideoView
          player={player}
          style={styles.video}
          nativeControls
          contentFit="contain"
          fullscreenOptions={{ enable: true }}
          playsInline
          accessibilityLabel={Platform.OS === 'web' ? undefined : videoLabel}
          testID="draft-preview"
        />
        {sourceResolutionPending && <SourceLoadingStatus label="Loading Story preview…" />}
      </View>
      {showPlaybackError && (
        <ThemedText>We couldn’t play this take. You can still finish or record again.</ThemedText>
      )}
      <View style={styles.note}>
        <ThemedText type="smallBold">Story title (optional)</ThemedText>
        <TextInput
          testID="story-title-input"
          accessibilityLabel="Story title (optional)"
          value={title}
          onChangeText={(value) => onChangeTitle(Array.from(normalizeStoryTitleInput(value)).slice(0, STORY_TITLE_MAX_LENGTH).join(''))}
          editable={!busy}
          maxLength={STORY_TITLE_MAX_LENGTH}
          placeholder="Give your Story a name"
          returnKeyType={Platform.OS === 'web' ? undefined : 'done'}
          enterKeyHint="done"
          onSubmitEditing={() => Keyboard.dismiss()}
          style={styles.singleLineInput}
          selectionColor={Palette.sageButton}
        />
        <ThemedText
          testID="story-title-counter"
          type="small"
          themeColor="textSecondary"
          style={styles.counter}
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${titleLength} of ${STORY_TITLE_MAX_LENGTH} characters used`}>
          {`${titleLength}/${STORY_TITLE_MAX_LENGTH}`}
        </ThemedText>
      </View>
      <View style={styles.note}>
        <ThemedText type="smallBold">{label} (optional)</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{hint}</ThemedText>
        <TextInput
          ref={input}
          testID="story-note-input"
          accessibilityLabel={label}
          accessibilityHint={hint}
          value={note}
          onChangeText={(value) => onChangeNote(Array.from(value).slice(0, STORY_NOTE_MAX_LENGTH).join(''))}
          editable={!busy}
          multiline
          returnKeyType={Platform.OS === 'web' ? undefined : 'done'}
          enterKeyHint="done"
          submitBehavior="blurAndSubmit"
          // React Native Web 0.21 still uses this prop for multiline Enter handling.
          blurOnSubmit={Platform.OS === 'web' ? true : undefined}
          onSubmitEditing={() => {
            input.current?.blur();
            Keyboard.dismiss();
          }}
          textAlignVertical="top"
          style={styles.input}
          selectionColor={Palette.sageButton}
        />
        <ThemedText
          testID="story-note-counter"
          type="small"
          themeColor="textSecondary"
          style={styles.counter}
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${noteLength} of ${STORY_NOTE_MAX_LENGTH} characters used`}>
          {`${noteLength}/${STORY_NOTE_MAX_LENGTH}`}
        </ThemedText>
      </View>
    </View>
  );
}

function DraftPlaybackErrorListener({ player }: { player: ReturnType<typeof useVideoPlayer> }) {
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') {
      console.warn('[draft-review] playback error draft');
    }
  });
  return null;
}

const styles = StyleSheet.create({
  content: {
    gap: SpacingScale.lg,
  },
  preview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    backgroundColor: Palette.playerChrome,
  },
  video: {
    width: '100%',
    height: '100%',
  },
  note: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  input: {
    minHeight: 112,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
    color: Palette.ink,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  singleLineInput: {
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
    color: Palette.ink,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  counter: {
    alignSelf: 'flex-end',
  },
});
