import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/** Bookshelf header with the approved copy from PRD §9.4. */
export function BookshelfHeader({ name }: { name: string }) {
  return (
    <View style={styles.container}>
      <ThemedText type="subtitle" accessibilityRole="header">
        {name}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.tagline}>
        A library from loved ones
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  tagline: {
    fontStyle: 'italic',
  },
});
