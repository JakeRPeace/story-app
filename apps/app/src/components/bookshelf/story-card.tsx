import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { StoryDate } from '@/components/bookshelf/story-date';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { type StorySummary } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

/** Warm fallback treatments for Stories without a book cover (PRD §9.4, §13; P-04 open). */
const FALLBACK = {
  'book-reading': { background: '#F6E3C8', foreground: '#6B4423', badge: 'Book' },
  personal: { background: '#F9D9DC', foreground: '#7A2E3A', badge: 'Personal Story' },
} as const;

/** First letter of a title, skipping a leading "The ", "A " or "An " (fallback art only; P-04). */
export function coverInitial(title: string): string {
  const significant = title.trim().replace(/^(the|an|a)\s+/i, '');
  return (significant || title).charAt(0).toUpperCase();
}

export function StoryCover({ story }: { story: StorySummary }) {
  const fallback = FALLBACK[story.type];

  if (story.coverUrl) {
    return (
      <Image
        source={{ uri: story.coverUrl }}
        style={styles.cover}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
    );
  }

  return (
    <View style={[styles.cover, styles.fallback, { backgroundColor: fallback.background }]}>
      <ThemedText style={[styles.fallbackGlyph, { color: fallback.foreground }]}>
        {story.type === 'personal' ? '❤️' : coverInitial(story.title)}
      </ThemedText>
      <ThemedText type="smallBold" style={[styles.fallbackBadge, { color: fallback.foreground }]}>
        {fallback.badge}
      </ThemedText>
    </View>
  );
}

export function ReaderAvatar({ name, imageUrl }: { name: string; imageUrl?: string }) {
  if (imageUrl) {
    return <Image source={{ uri: imageUrl }} style={styles.avatar} accessibilityIgnoresInvertColors />;
  }
  return (
    <ThemedView type="backgroundSelected" style={[styles.avatar, styles.avatarFallback]}>
      <ThemedText type="smallBold">{name.charAt(0).toUpperCase()}</ThemedText>
    </ThemedView>
  );
}

export function StoryCard({ story }: { story: StorySummary }) {
  const date = useStoryDate(story.createdAt);

  return (
    <Link href={{ pathname: '/story/[id]', params: { id: story.id } }} asChild>
      <Pressable
        accessibilityLabel={[story.title, `read by ${story.readerName}`, date]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => pressed && styles.pressed}>
        <ThemedView type="backgroundElement" style={styles.container}>
          <StoryCover story={story} />
          <View style={styles.details}>
            <ThemedText type="default" style={styles.title} numberOfLines={2}>
              {story.title}
            </ThemedText>
            <View style={styles.readerRow}>
              <ReaderAvatar name={story.readerName} imageUrl={story.readerImageUrl} />
              <ThemedText type="small">{`Read by ${story.readerName}`}</ThemedText>
            </View>
            <StoryDate isoDate={story.createdAt} type="small" />
          </View>
        </ThemedView>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
  cover: {
    width: 84,
    aspectRatio: 3 / 4,
    borderRadius: Spacing.two,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    padding: Spacing.one,
  },
  fallbackGlyph: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: 700,
  },
  fallbackBadge: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  details: {
    flex: 1,
    justifyContent: 'center',
    gap: Spacing.one,
  },
  title: {
    fontWeight: 700,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
