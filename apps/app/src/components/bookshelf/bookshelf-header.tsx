import { StyleSheet, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale } from '@/constants/theme';

/** Bookshelf header: Parent keeps PRD §9.4 tagline; Reader uses child-facing section copy. */
export function BookshelfHeader({
  name,
  tagline = 'Stories from loved ones',
}: {
  name: string;
  /** Pass `null` to omit the tagline (Reader child section headings). */
  tagline?: string | null;
}) {
  return (
    <View style={styles.container}>
      <View style={styles.artworkRow}>
        <GardenArtwork variant="sprig" style={styles.artwork} />
      </View>
      <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
        {name}
      </ThemedText>
      {tagline ? (
        <ThemedText themeColor="textSecondary" style={styles.tagline}>
          {tagline}
        </ThemedText>
      ) : null}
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
