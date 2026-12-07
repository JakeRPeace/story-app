import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';

/**
 * Tactile letterpress paper bookplate card (docs/design/design-blueprint.md).
 * Warm ivory paper stock with subtle hairline border, parchment bottom bevel,
 * and soft walnut elevation. Optional `tone="vellum"` for quieter secondary cards.
 */
export function BookplateCard({
  children,
  style,
  tone = 'card',
  framed = false,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'card' | 'vellum' | 'meadow';
  /** Adds a subtle inner antique bookplate hairline frame (used for choice cards & overlays). */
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
      {framed ? <View style={styles.innerFrame} pointerEvents="none" /> : null}
      {children}
    </View>
  );
}

/**
 * Slender warm walnut wooden shelf ledge grounding Bookshelf cards on Your Library.
 */
export function ShelfLedge({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.shelf, style]}>
      <View style={styles.shelfHighlight} />
    </View>
  );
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
    borderColor: Palette.hairline,
    borderBottomColor: Palette.bevelEdge,
  },
  meadow: {
    backgroundColor: Palette.meadowTint,
    borderColor: Palette.sage,
    borderBottomColor: Palette.leafLine,
  },
  innerFrame: {
    position: 'absolute',
    top: 6,
    right: 6,
    bottom: 6,
    left: 6,
    borderRadius: Radii.lg - 2,
    borderWidth: 1,
    borderColor: 'rgba(187, 167, 137, 0.36)',
  },
  shelf: {
    height: 9,
    borderRadius: 4,
    backgroundColor: Palette.shelfWood,
    borderTopWidth: 1,
    borderTopColor: Palette.shelfWoodLight,
    borderBottomWidth: 2,
    borderBottomColor: Palette.shelfWoodDark,
    overflow: 'hidden',
    ...Shadows?.shelf,
    ...Platform.select({
      web: {
        backgroundImage: `linear-gradient(180deg, ${Palette.shelfWoodLight} 0%, ${Palette.shelfWood} 48%, ${Palette.shelfWoodDark} 100%)`,
      } as ViewStyle,
      default: {},
    }),
  },
  shelfHighlight: {
    height: 1.5,
    backgroundColor: 'rgba(255, 248, 236, 0.28)',
  },
});
