import { StyleSheet, View } from 'react-native';

import { Palette } from '@/constants/theme';

/**
 * Soft non-interactive watercolor washes tucked along screen margins.
 * Strictly decorative — never placed under controls as a contrast carrier.
 */
export function PaperWash() {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}>
      <View style={styles.topLeftSage} />
      <View style={styles.bottomRightBiscuit} />
    </View>
  );
}

const styles = StyleSheet.create({
  topLeftSage: {
    position: 'absolute',
    top: -64,
    left: -72,
    width: 240,
    height: 190,
    borderRadius: 120,
    backgroundColor: Palette.sageWash,
    opacity: 0.22,
  },
  bottomRightBiscuit: {
    position: 'absolute',
    bottom: -70,
    right: -76,
    width: 260,
    height: 220,
    borderRadius: 130,
    backgroundColor: Palette.biscuitWash,
    opacity: 0.28,
  },
});
