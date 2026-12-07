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
    : tone === 'warning'
      ? styles.warning
      : styles.biscuit;
  const textTone = tone === 'active' || tone === 'book'
    ? styles.meadowText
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
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  meadow: {
    backgroundColor: Palette.meadowTint,
    borderColor: Palette.sageWash,
  },
  meadowText: {
    color: Palette.meadowInk,
  },
  biscuit: {
    backgroundColor: Palette.biscuitTint,
    borderColor: Palette.bevelEdge,
  },
  biscuitText: {
    color: Palette.chestnut,
  },
  warning: {
    backgroundColor: Palette.errorTint,
    borderColor: Palette.errorRule,
  },
  warningText: {
    color: Palette.errorInk,
  },
});
