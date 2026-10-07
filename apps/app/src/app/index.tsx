import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookshelfHeader } from '@/components/bookshelf/bookshelf-header';
import { EmptyBookshelf } from '@/components/bookshelf/empty-bookshelf';
import { StoryCard } from '@/components/bookshelf/story-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { storyRepository } from '@/data/story-repository';

/** Keeps Story cards readable on wide screens (web, tablet landscape). */
const BookshelfMaxWidth = 600;

export default function BookshelfScreen() {
  const bookshelf = storyRepository.getDefaultBookshelf();
  const stories = bookshelf ? storyRepository.listStories(bookshelf.id) : [];

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {bookshelf ? (
              <>
                <BookshelfHeader name={bookshelf.name} />
                {stories.length === 0 ? (
                  <EmptyBookshelf childName={bookshelf.childName} />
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
