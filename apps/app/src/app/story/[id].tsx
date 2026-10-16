import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { StoryDate } from '@/components/bookshelf/story-date';
import { PlayerButton } from '@/components/player/player-buttons';
import { StoryPlayer } from '@/components/player/story-player';
import { StoryNote } from '@/components/story-note';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, MaxContentWidth, SpacingScale } from '@/constants/theme';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { useLocalStories, storyRepository } from '@/data';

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
  return (await storyRepository.listStoryIds()).map((id) => ({ id }));
}

/**
 * Story Player (PRD §9.16). "Up Next" follows the default Bookshelf's order
 * (newest first) until Your Library lets a person arrive from another Bookshelf.
 */
export default function StoryPlayerScreen() {
  const { repository, hydrated, loadError, retryLoad } = useLocalStories();
  const { session, provider: authProvider, status: authStatus } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const viewer = resolveStoryViewer(session, authProvider);
  const story = id && viewer ? repository.getStory(id, viewer) : undefined;
  const bookshelf = repository.getDefaultBookshelf();
  const nextStory =
    story && bookshelf && viewer
      ? repository.getNextStory(bookshelf.id, story.id, viewer)
      : undefined;


  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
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
                  <StoryPlayer key={story.id} story={story} nextStory={nextStory} showNote={false} />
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
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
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
});
