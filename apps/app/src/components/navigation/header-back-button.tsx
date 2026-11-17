import { Pressable, StyleSheet, Text } from 'react-native';

import { FontFamily, Palette } from '@/constants/theme';

/** Shared 44×44 header back control used by stack screens that opt out of the native-stack default. */
export function HeaderBackButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Back to ${label}`}
      testID="header-back-button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.headerBackTarget, pressed && styles.headerBackPressed]}>
      <Text style={styles.headerBackLabel}>{`‹ ${label}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerBackTarget: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  headerBackLabel: {
    color: Palette.sageButton,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 14,
  },
  headerBackPressed: { opacity: 0.7 },
});
