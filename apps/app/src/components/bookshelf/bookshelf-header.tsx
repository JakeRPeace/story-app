import { StyleSheet, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale } from '@/constants/theme';

/** Bookshelf header with the approved copy from PRD §9.4. */
export function BookshelfHeader({ name }: { name: string }) {
  return (
    <View style={styles.container}>
      <View style={styles.artworkRow}>
        <GardenArtwork variant="sprig" style={styles.artwork} />
      </View>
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
    gap: 0,
  },
  artworkRow: {
    height: 46,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  artwork: {
    width: 76,
    height: 46,
  },
  title: {
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 32,
    lineHeight: 40,
    color: Palette.leaf,
  },
  tagline: {
    marginTop: SpacingScale.xs,
    fontSize: 15,
    lineHeight: 15 * 1.65,
    color: Palette.muted,
    fontFamily: FontFamily.bodyItalic,
  },
});
