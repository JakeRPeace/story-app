import { Link, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { storyRepository } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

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
  return storyRepository.listStoryIds().map((id) => ({ id }));
}

function BackToBookshelf() {
  return (
    <Link href="/" dismissTo asChild>
      <Pressable style={({ pressed }) => pressed && styles.pressed}>
        <ThemedView type="backgroundSelected" style={styles.button}>
          <ThemedText type="smallBold">Back to Bookshelf</ThemedText>
        </ThemedView>
      </Pressable>
    </Link>
  );
}

function StoryDate({ isoDate }: { isoDate: string }) {
  const date = useStoryDate(isoDate);
  return <ThemedText themeColor="textSecondary">{date}</ThemedText>;
}

/**
 * Placeholder Story Player (PRD §9.16). Playback with expo-video and the
 * Up Next / The End states arrive in the next milestone PR.
 */
export default function StoryPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const story = id ? storyRepository.getStory(id) : undefined;

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {story ? (
              <View style={styles.storyLayout}>
                <ThemedView
                  type="backgroundElement"
                  style={styles.player}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel="Story playback is coming soon">
                  {/* Decorative only: playback is not available yet, so nothing here is pressable. */}
                  <ThemedText
                    style={styles.placeholderGlyph}
                    aria-hidden
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants">
                    🎬
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Playback is coming soon
                  </ThemedText>
                </ThemedView>
                <View style={[styles.meta, styles.details]}>
                  <ThemedText type="subtitle" accessibilityRole="header">
                    {story.title}
                  </ThemedText>
                  <View style={styles.readerRow}>
                    <ReaderAvatar name={story.readerName} imageUrl={story.readerImageUrl} />
                    <ThemedText style={styles.readBy}>{`Read by ${story.readerName}`}</ThemedText>
                  </View>
                  <StoryDate isoDate={story.createdAt} />
                  <View style={styles.actions}>
                    <BackToBookshelf />
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.meta}>
                <ThemedText type="subtitle" accessibilityRole="header">
                  We couldn&apos;t find this Story.
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  It may have been removed from this Bookshelf.
                </ThemedText>
                <View style={styles.actions}>
                  <BackToBookshelf />
                </View>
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
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  storyLayout: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.four,
  },
  player: {
    flexGrow: 3,
    flexShrink: 1,
    flexBasis: PLAYER_BASIS,
    aspectRatio: 16 / 9,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  placeholderGlyph: {
    fontSize: 32,
    lineHeight: 40,
    opacity: 0.6,
  },
  meta: {
    gap: Spacing.two,
  },
  details: {
    flexGrow: 2,
    flexShrink: 1,
    flexBasis: DETAILS_BASIS,
  },
  actions: {
    alignItems: 'flex-start',
    marginTop: Spacing.two,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  readBy: {
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.7,
  },
  button: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
  },
});
