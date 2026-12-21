import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Palette, SpacingScale, Tactile } from '@/constants/theme';

/**
 * Clean warm-cream card container matching the Hybrid Prototype direction.
 * Keeps `framed` and `ShelfLedge` exports for caller/test compatibility.
 */
export function BookplateCard({
  children,
  style,
  tone = 'card',
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'card' | 'vellum' | 'meadow';
  /** Accepted for compatibility; prototype cards omit double inner frames. */
  framed?: boolean;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        tone === 'vellum' && styles.vellum,
        tone === 'meadow' && styles.meadow,
        style,
      ]}>
      {children}
    </View>
  );
}

/** Kept as a no-op export for compatibility; prototype omits heavy wooden shelf bars. */
export function ShelfLedge(_props: { style?: StyleProp<ViewStyle> }) {
  return null;
}

const styles = StyleSheet.create({
  card: {
    ...Tactile?.bookplateCard,
    padding: SpacingScale.lg,
    gap: SpacingScale.md,
    position: 'relative',
  },
  vellum: {
    backgroundColor: Palette.vellum,
    borderColor: Palette.bevelEdge,
  },
  meadow: {
    backgroundColor: Palette.sageSoft,
    borderColor: Palette.sageWash,
  },
});
