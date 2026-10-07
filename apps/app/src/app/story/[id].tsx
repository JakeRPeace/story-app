import { Link, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { storyRepository } from '@/data/story-repository';
import { useHydratedWindowDimensions } from '@/hooks/use-hydrated-window-dimensions';
import { useStoryDate } from '@/hooks/use-story-date';

/** Player width before window size is known (web server render): 560 x 315. */
const DEFAULT_PLAYER_MAX_WIDTH = 560;
/** Portrait: the player takes at most this share of the window height. */
const PORTRAIT_PLAYER_HEIGHT_SHARE = 0.45;
/** Landscape needs at least this width to lay out side by side. */
const LANDSCAPE_MIN_WIDTH = 568;

/**
 * Keeps the title, Reader, date and Back to Bookshelf above the fold: in landscape
 * the player sits beside the details; in portrait its height is capped.
 */
function usePlayerLayout() {
  const window = useHydratedWindowDimensions();
  if (!window) {
    return { landscape: false, playerMaxWidth: DEFAULT_PLAYER_MAX_WIDTH };
  }
  const landscape = window.width > window.height && window.width >= LANDSCAPE_MIN_WIDTH;
  const verticalChrome = Spacing.five * 2;
  const playerMaxHeight = landscape
    ? window.height - verticalChrome
    : window.height * PORTRAIT_PLAYER_HEIGHT_SHARE;
  return { landscape, playerMaxWidth: Math.max(0, playerMaxHeight) * (16 / 9) };
}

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
  const { landscape, playerMaxWidth } = usePlayerLayout();

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {story ? (
              <View style={[styles.storyLayout, landscape && styles.storyLayoutLandscape]}>
                <ThemedView
                  type="backgroundElement"
                  style={[
                    styles.player,
                    landscape && styles.playerLandscape,
                    { maxWidth: playerMaxWidth },
                  ]}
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
                <View style={[styles.meta, landscape && styles.metaLandscape]}>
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
    gap: Spacing.four,
  },
  storyLayoutLandscape: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  player: {
    width: '100%',
    alignSelf: 'center',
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
  playerLandscape: {
    width: 'auto',
    flex: 3,
  },
  meta: {
    gap: Spacing.two,
  },
  metaLandscape: {
    flex: 2,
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
