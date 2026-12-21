import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Palette, SpacingScale } from '@/constants/theme';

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
    borderRadius: 13,
    borderWidth: 0,
    borderLeftWidth: 3,
    borderLeftColor: Palette.sage,
    backgroundColor: Palette.meadowTint,
  },
  warm: {
    borderLeftColor: Palette.rose,
    backgroundColor: Palette.notice,
  },
  error: {
    borderLeftColor: Palette.errorInk,
    backgroundColor: Palette.errorTint,
  },
});
