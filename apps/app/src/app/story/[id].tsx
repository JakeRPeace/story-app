import { Link, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { storyRepository } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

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
              <>
                <ThemedView
                  type="backgroundElement"
                  style={styles.player}
                  accessibilityLabel="Story playback is coming soon">
                  <ThemedText style={styles.playGlyph}>▶</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Playback is coming soon
                  </ThemedText>
                </ThemedView>
                <View style={styles.meta}>
                  <ThemedText type="subtitle" accessibilityRole="header">
                    {story.title}
                  </ThemedText>
                  <View style={styles.readerRow}>
                    <ReaderAvatar name={story.readerName} imageUrl={story.readerImageUrl} />
                    <ThemedText style={styles.readBy}>{`Read by ${story.readerName}`}</ThemedText>
                  </View>
                  <StoryDate isoDate={story.createdAt} />
                </View>
              </>
            ) : (
              <View style={styles.meta}>
                <ThemedText type="subtitle" accessibilityRole="header">
                  We couldn&apos;t find this Story.
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  It may have been removed from this Bookshelf.
                </ThemedText>
              </View>
            )}
            <BackToBookshelf />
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
    gap: Spacing.four,
    alignItems: 'flex-start',
  },
  player: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  playGlyph: {
    fontSize: 48,
    lineHeight: 56,
  },
  meta: {
    gap: Spacing.two,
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
