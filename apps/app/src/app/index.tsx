import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookshelfHeader } from '@/components/bookshelf/bookshelf-header';
import { EmptyBookshelf } from '@/components/bookshelf/empty-bookshelf';
import { StoryCard } from '@/components/bookshelf/story-card';
import { clearAutoplayRequest } from '@/components/player/autoplay-intent';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BookshelfMaxWidth, Spacing } from '@/constants/theme';
import { storyRepository } from '@/data/story-repository';

// TODO(A-03): delete when real auth lands
const DevLoginPanel = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
  : null;

export default function BookshelfScreen() {
  const bookshelf = storyRepository.getDefaultBookshelf();
  const stories = bookshelf ? storyRepository.listStories(bookshelf.id) : [];

  // Back on the Bookshelf, a pending "Play Next Story" request no longer applies.
  useFocusEffect(
    useCallback(() => {
      clearAutoplayRequest();
    }, []),
  );

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {DevLoginPanel && <DevLoginPanel />}
            {bookshelf ? (
              <>
                <BookshelfHeader name={bookshelf.name} />
                {stories.length === 0 ? (
                  <EmptyBookshelf bookshelfName={bookshelf.name} childName={bookshelf.childName} />
                ) : (
                  <View style={styles.list}>
                    {stories.map((story) => (
                      <StoryCard key={story.id} story={story} />
                    ))}
                  </View>
                )}
              </>
            ) : (
              <ThemedText>We couldn&apos;t find this Bookshelf.</ThemedText>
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
    maxWidth: BookshelfMaxWidth,
    gap: Spacing.four,
  },
  list: {
    gap: Spacing.three,
  },
});
