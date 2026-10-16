import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { StoryDate } from '@/components/bookshelf/story-date';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { StoryPlayer } from '@/components/player/story-player';
import { StoryNote } from '@/components/story-note';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, MaxContentWidth, Radii, SpacingScale } from '@/constants/theme';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { STORY_TITLE_MAX_LENGTH, useAppStories } from '@/data';
import { fixtureStoryRepository } from '@/data/story-repository';

/**
 * Layout without window measurements, so web server render, hydration and native
 * all agree: the player and details share a wrapping row. When the content area
 * is at least PLAYER_BASIS + DETAILS_BASIS + gap (564px) wide, as in landscape
 * phones, tablets and desktop, they sit side by side and the 16:9 player stays
 * short enough to keep the details above the fold; narrower (portrait phones)
 * the row wraps and they stack.
 */
const PLAYER_BASIS = 320;
const DETAILS_BASIS = 220;

/** Pre-render each fixture Story for `web.output: "static"` exports. */
export async function generateStaticParams(): Promise<Record<string, string>[]> {
  return fixtureStoryRepository.listStoryIds().map((id) => ({ id }));
}

/**
 * Story Player (PRD §9.16). The originating Bookshelf scopes both access and
 * Up Next; old deep links without a shelf resolve only within accessible shelves.
 */
export default function StoryPlayerScreen() {
  const { id, bookshelfId: requestedBookshelfId } = useLocalSearchParams<{ id: string; bookshelfId?: string }>();
  const { repository, hydrated, loadError, retryLoad } = useAppStories(id);
  const { session, provider: authProvider, status: authStatus } = useAuth();
  const libraryViewer = resolveStoryViewer(session);
  const bookshelves = libraryViewer ? repository.listBookshelves(libraryViewer) : [];
  const bookshelf = libraryViewer && id
    ? requestedBookshelfId
      ? bookshelves.find((item) => item.id === requestedBookshelfId)
      : bookshelves.find((item) => repository.getStory(id, libraryViewer, item.id))
    : undefined;
  const viewer = resolveStoryViewer(session, bookshelf?.id);
  const story = id && viewer && bookshelf ? repository.getStory(id, viewer, bookshelf.id) : undefined;
  const nextStory =
    story && bookshelf && viewer
      ? repository.getNextStory(bookshelf.id, story.id, viewer)
      : undefined;


  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {bookshelf && (
              <PlayerLinkButton
                href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }}
                label="Back to Bookshelf"
                testID="player-back-to-bookshelf"
                variant="tertiary"
              />
            )}
            {loadError && (
              <View style={styles.meta}>
                <ThemedText>We couldn&apos;t open your saved Stories.</ThemedText>
                <PlayerButton label="Try again" testID="retry-load" onPress={() => void retryLoad()} />
              </View>
            )}
            {!story && (!hydrated || (authProvider !== 'local' && authStatus === 'loading')) ? (
              <ThemedText>Opening your Story…</ThemedText>
            ) : story ? (
              <View style={styles.storyLayout}>
                  <View style={styles.player}>
                  <StoryPlayer key={story.id} story={story} nextStory={nextStory} bookshelfId={bookshelf?.id} showNote={false} />
                </View>
                <View style={[styles.meta, styles.details]}>
                  <ThemedText type="subtitle" accessibilityRole="header">
                    {story.title}
                  </ThemedText>
                  <View style={styles.readerRow}>
                    <ReaderAvatar
                      name={story.readerName}
                      nameMissing={story.readerNameMissing}
                      imageUrl={story.readerImageUrl}
                    />
                    <ThemedText style={styles.readBy}>{`Read by ${story.readerName}`}</ThemedText>
                  </View>
                  <StoryDate isoDate={story.createdAt} />
                  <StoryNote story={story} />
                  {viewer?.role === 'reader' && viewer.id === story.readerId && story.titleEditable && (
                    <StoryTitleEditor
                      key={`${story.id}:${story.customTitle ?? ''}`}
                      currentTitle={story.customTitle ?? ''}
                      onSave={async (title) => {
                        await repository.updateStoryTitle(story.id, title || undefined, viewer);
                      }}
                    />
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.meta}>
                <ThemedText type="subtitle" accessibilityRole="header">
                  We couldn&apos;t find this Story.
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  {viewer
                    ? 'It may have been removed from this Bookshelf.'
                    : authStatus === 'signed-out'
                      ? 'Sign in to see Stories on this Bookshelf.'
                      : 'This Story is not available to this account.'}
                </ThemedText>
                {bookshelf
                  ? <PlayerLinkButton href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} label="Back to Bookshelf" />
                  : <PlayerLinkButton href="/" label="Back to Your Library" />}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function StoryTitleEditor({ currentTitle, onSave }: {
  currentTitle: string;
  onSave(title: string): Promise<void>;
}) {
  const [value, setValue] = useState(currentTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const titleLength = Array.from(value).length;

  return (
    <View style={styles.titleEditor}>
      <ThemedText type="smallBold">Story title (optional)</ThemedText>
      <TextInput
        testID="story-title-edit-input"
        accessibilityLabel="Story title"
        placeholder="Add a Story title"
        value={value}
        onChangeText={(next) => setValue(Array.from(next).slice(0, STORY_TITLE_MAX_LENGTH).join(''))}
        editable={!busy}
        maxLength={STORY_TITLE_MAX_LENGTH}
        style={styles.titleInput}
      />
      <ThemedText
        testID="story-title-edit-counter"
        type="small"
        themeColor="textSecondary"
        style={styles.titleCounter}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${titleLength} of ${STORY_TITLE_MAX_LENGTH} characters used`}>
        {`${titleLength}/${STORY_TITLE_MAX_LENGTH}`}
      </ThemedText>
      <PlayerButton
        label={busy ? 'Saving…' : 'Save title'}
        testID="save-story-title"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError(false);
          void onSave(value.trim()).catch(() => setError(true)).finally(() => setBusy(false));
        }}
      />
      {error && <ThemedText>We couldn&apos;t save this Story title. Try again.</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.page,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingVertical: SpacingScale.xxl,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  storyLayout: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SpacingScale.xl,
  },
  player: {
    flexGrow: 3,
    flexShrink: 1,
    flexBasis: PLAYER_BASIS,
  },
  meta: {
    gap: SpacingScale.sm,
  },
  details: {
    flexGrow: 2,
    flexShrink: 1,
    flexBasis: DETAILS_BASIS,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  readBy: {
    fontFamily: FontFamily.body,
    color: Palette.muted,
  },
  titleEditor: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  titleInput: {
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    color: Palette.ink,
    fontFamily: FontFamily.body,
  },
  titleCounter: {
    alignSelf: 'flex-end',
  },
});
