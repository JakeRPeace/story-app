import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale } from '@/constants/theme';
import type { StorySummary } from '@/data/story-repository';

/** Warm cream note slip matching the Hybrid Prototype notice treatment; hidden when absent. */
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
    backgroundColor: Palette.notice,
    borderLeftWidth: 3,
    borderLeftColor: Palette.rose,
    borderRadius: 13,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    gap: SpacingScale.xs,
  },
  heading: {
    color: Palette.leaf,
    fontFamily: FontFamily.bodyBold,
    fontWeight: '700',
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  body: {
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontStyle: 'italic',
    fontSize: 15,
    lineHeight: 22,
  },
});
