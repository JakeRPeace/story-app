import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { FontFamily, Palette, SpacingScale } from '@/constants/theme';

export function SourceLoadingStatus({ label }: { label: string }) {
  return (
    <View
      testID="source-loading-status"
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      {...(Platform.OS === 'web' ? { role: 'status' as const, 'aria-live': 'polite' as const } : null)}>
      <ActivityIndicator color={Palette.sageLight} accessible={false} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    backgroundColor: 'rgba(55, 53, 46, 0.94)',
  },
  label: {
    color: Palette.paper,
    fontFamily: FontFamily.body,
    fontSize: 14,
    textAlign: 'center',
  },
});
