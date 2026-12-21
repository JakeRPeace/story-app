import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import type { StorySummary } from '@/data/story-repository';

/** Handwritten bookmark-slip presentation for a Reader's Story note; hidden when absent. */
export function StoryNote({ story }: { story: Pick<StorySummary, 'note' | 'readerName'> }) {
  if (!story.note) return null;
  return (
    <View style={styles.card} testID="story-note">
      <ThemedText type="smallBold" accessibilityRole="header" style={styles.heading}>
        {`A note from ${story.readerName}`}
      </ThemedText>
      <ThemedText style={styles.body}>{story.note}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.vellum,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.bevelStrong,
    borderRadius: Radii.md,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    gap: SpacingScale.xs,
    ...Shadows?.card,
  },
  heading: {
    color: Palette.chestnut,
    fontFamily: FontFamily.bodyBold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  body: {
    color: Palette.inkStrong,
    fontFamily: FontFamily.bodyItalic,
    fontSize: 15,
    lineHeight: 23,
  },
});
