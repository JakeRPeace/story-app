import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { Camera, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';

import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';

export function PermissionGate({
  children,
  onPermissionLost,
}: {
  children: ReactNode;
  onPermissionLost?: () => void;
}) {
  const [cameraPermission, requestCameraPermission, getCameraPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission, getMicrophonePermission] = useMicrophonePermissions();
  const [requesting, setRequesting] = useState(false);

  const refreshPermissions = useCallback(async () => {
    const current = await Promise.allSettled([
      Camera.getCameraPermissionsAsync(),
      Camera.getMicrophonePermissionsAsync(),
    ]);
    const camera = current[0].status === 'fulfilled' ? current[0].value : undefined;
    const microphone = current[1].status === 'fulfilled' ? current[1].value : undefined;
    if (camera && microphone && (!camera.granted || !microphone.granted)) onPermissionLost?.();
    await Promise.allSettled([getCameraPermission(), getMicrophonePermission()]);
  }, [getCameraPermission, getMicrophonePermission, onPermissionLost]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermissions();
    });
    return () => subscription.remove();
  }, [refreshPermissions]);

  async function askForPermissions() {
    if (requesting) return;
    setRequesting(true);
    try {
      try {
        await requestCameraPermission();
      } catch {
        // Still ask for microphone access, in the requested order.
      }
      try {
        await requestMicrophonePermission();
      } catch {
        // The settings card below explains how to try again.
      }
    } finally {
      setRequesting(false);
    }
  }

  if (!cameraPermission || !microphonePermission) {
    return (
      <View style={styles.card}>
        <ThemedText>Getting your camera and microphone ready…</ThemedText>
      </View>
    );
  }

  const hasUndetermined = [cameraPermission, microphonePermission].some(
    (permission) => permission.status === 'undetermined',
  );
  if (hasUndetermined) {
    return (
      <View style={styles.card}>
        <ThemedText type="subtitle" style={styles.heading}>Before you record</ThemedText>
        <ThemedText>
          We&apos;ll ask to use your camera and microphone so your family can see and hear you. Your Story stays on this phone.
        </ThemedText>
        <PlayerButton
          label="Continue"
          testID="permission-continue"
          variant="onMediaPrimary"
          disabled={requesting}
          onPress={() => void askForPermissions()}
        />
      </View>
    );
  }

  if (!cameraPermission.granted || !microphonePermission.granted) {
    const canAskAgain =
      (!cameraPermission.granted && cameraPermission.canAskAgain) ||
      (!microphonePermission.granted && microphonePermission.canAskAgain);
    return (
      <View style={styles.card}>
        <ThemedText type="subtitle" style={styles.heading}>Camera or microphone is turned off</ThemedText>
        <ThemedText>You can turn them on in Settings, then come back here.</ThemedText>
        <PlayerButton
          label="Open Settings"
          variant="onMediaPrimary"
          onPress={() => void Linking.openSettings().catch(() => {})}
        />
        {canAskAgain && (
          <PlayerButton
            label="Try again"
            disabled={requesting}
            onPress={() => void askForPermissions()}
          />
        )}
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  heading: {
    fontFamily: FontFamily.serif,
  },
});
