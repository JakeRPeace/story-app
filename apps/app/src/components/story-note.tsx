import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Palette, Radii, SpacingScale } from '@/constants/theme';
import type { StorySummary } from '@/data/story-repository';

/** Family content stays with its Story; nothing is rendered when the note is absent. */
export function StoryNote({ story }: { story: Pick<StorySummary, 'note' | 'readerName'> }) {
  if (!story.note) return null;
  return (
    <View style={styles.card} testID="story-note">
      <ThemedText type="smallBold" accessibilityRole="header">{`A note from ${story.readerName}`}</ThemedText>
      <ThemedText selectable>{story.note}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.page,
    borderRadius: Radii.md,
    padding: SpacingScale.md,
    gap: SpacingScale.sm,
  },
});
