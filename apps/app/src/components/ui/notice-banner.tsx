import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Palette, Radii, SpacingScale } from '@/constants/theme';

export type NoticeTone = 'info' | 'warm' | 'error';

/**
 * Quiet letterpress callout banner with a 3px tactile left accent rule.
 */
export function NoticeBanner({
  children,
  tone = 'info',
  style,
  testID,
}: {
  children: ReactNode;
  tone?: NoticeTone;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={tone === 'error' ? undefined : 'polite'}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[
        styles.banner,
        tone === 'warm' && styles.warm,
        tone === 'error' && styles.error,
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: SpacingScale.sm,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.moss,
    backgroundColor: Palette.meadowTint,
  },
  warm: {
    borderColor: Palette.bevelEdge,
    borderLeftColor: Palette.chestnut,
    backgroundColor: Palette.vellum,
  },
  error: {
    borderColor: Palette.errorRule,
    borderLeftColor: Palette.errorInk,
    backgroundColor: Palette.errorTint,
  },
});
