import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { SpacingScale } from '@/constants/theme';

/** Unknown routes (and the static export's +not-found.html) land here. */
export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={styles.content}>
        <ThemedText type="subtitle" accessibilityRole="header">We couldn&apos;t find this page.</ThemedText>
        <PlayerLinkButton href="/" label="Back to Your Library" />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: SpacingScale.lg, padding: SpacingScale.lg, justifyContent: 'center' },
});
