import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Palette, Radii, SpacingScale } from '@/constants/theme';

export type StatusSealTone = 'active' | 'pending' | 'personal' | 'book' | 'warning';

/**
 * Rounded cardstock status/category seal (minimum 13px Lora SemiBold).
 */
export function StatusSeal({
  label,
  tone = 'active',
  style,
}: {
  label: string;
  tone?: StatusSealTone;
  style?: StyleProp<ViewStyle>;
}) {
  const containerTone = tone === 'active' || tone === 'book'
    ? styles.meadow
    : tone === 'personal'
      ? styles.personal
      : tone === 'warning'
        ? styles.warning
        : styles.biscuit;
  const textTone = tone === 'active' || tone === 'book'
    ? styles.meadowText
    : tone === 'personal'
      ? styles.personalText
      : tone === 'warning'
        ? styles.warningText
        : styles.biscuitText;

  return (
    <View style={[styles.seal, containerTone, style]}>
      <ThemedText type="pill" style={textTone}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  seal: {
    alignSelf: 'flex-start',
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  meadow: {
    backgroundColor: Palette.meadowTint,
  },
  meadowText: {
    color: Palette.meadowInk,
  },
  personal: {
    backgroundColor: Palette.blushWash,
  },
  personalText: {
    color: Palette.thumbPersonalInk,
  },
  biscuit: {
    backgroundColor: Palette.vellum,
  },
  biscuitText: {
    color: Palette.chestnut,
  },
  warning: {
    backgroundColor: Palette.stop,
  },
  warningText: {
    color: Palette.errorInk,
  },
});
