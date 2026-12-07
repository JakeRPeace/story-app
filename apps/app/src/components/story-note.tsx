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
    borderLeftColor: Palette.chestnut,
    borderRadius: Radii.lg,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    gap: SpacingScale.xs,
    ...Shadows?.card,
  },
  heading: {
    color: Palette.chestnut,
    fontFamily: FontFamily.bodySemiBold,
  },
  body: {
    color: Palette.ink,
    fontFamily: FontFamily.bodyItalic,
    fontSize: 15,
    lineHeight: 23,
  },
});
