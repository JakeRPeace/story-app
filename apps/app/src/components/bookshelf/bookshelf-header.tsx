import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale } from '@/constants/theme';

/** Bookshelf header with the approved copy from PRD §9.4. */
export function BookshelfHeader({ name }: { name: string }) {
  return (
    <View style={styles.container}>
      <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
        {name}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.tagline}>
        Stories from loved ones
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SpacingScale.xs,
  },
  title: {
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 32,
    lineHeight: 40,
    color: Palette.leaf,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 15 * 1.65,
    color: Palette.muted,
    fontFamily: FontFamily.bodyItalic,
  },
});
