import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

function runHaptic(effect: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  try {
    void effect().catch(() => {});
  } catch {
    // Haptics are optional and must not interrupt the action.
  }
}

export function hapticSuccess() {
  runHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

export function hapticLightImpact() {
  runHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}
