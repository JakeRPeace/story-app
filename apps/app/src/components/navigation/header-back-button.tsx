import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FontFamily, Palette } from '@/constants/theme';

/** Shared 44×44 header back control with botanical chevron icon. */
export function HeaderBackButton({
  label,
  onPress,
  tone = 'light',
}: {
  label: string;
  onPress: () => void;
  tone?: 'light' | 'dark';
}) {
  const color = tone === 'dark' ? Palette.playerInk : Palette.muted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Back to ${label}`}
      testID="header-back-button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.headerBackTarget, pressed && styles.headerBackPressed]}>
      <View style={styles.iconBox}>
        <GardenArtwork variant="icon-back" color={color} />
      </View>
      <Text style={[styles.headerBackLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerBackTarget: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  iconBox: {
    width: 16,
    height: 16,
  },
  headerBackLabel: {
    fontFamily: FontFamily.bodyMedium,
    fontWeight: '500',
    fontSize: 14,
    lineHeight: 20,
  },
  headerBackPressed: { opacity: 0.68 },
});
