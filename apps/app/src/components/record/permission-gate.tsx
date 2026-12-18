import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { Camera, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';

import { withNativeDialog } from '@/data/native-dialog-state';
import { reportClientFailure } from '@/data/client-failure-reporting';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale, Tactile } from '@/constants/theme';

export function PermissionGate({
  children,
  onPermissionLost,
  holdOpen = false,
}: {
  children: ReactNode;
  onPermissionLost?: () => void;
  holdOpen?: boolean;
}) {
  const [cameraPermission, requestCameraPermission, getCameraPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission, getMicrophonePermission] = useMicrophonePermissions();
  const [requesting, setRequesting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const refreshPermissions = useCallback(async () => {
    const current = await Promise.allSettled([
      Camera.getCameraPermissionsAsync(),
      Camera.getMicrophonePermissionsAsync(),
    ]);
    const camera = current[0].status === 'fulfilled' ? current[0].value : undefined;
    const microphone = current[1].status === 'fulfilled' ? current[1].value : undefined;
    if (!mountedRef.current) return;
    // Settings revocation usually kills the process; only recordAsync can confirm a saved take.
    if (camera?.granted === false || microphone?.granted === false) onPermissionLost?.();
    await Promise.allSettled([getCameraPermission(), getMicrophonePermission()]);
  }, [getCameraPermission, getMicrophonePermission, onPermissionLost]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermissions();
    });
    return () => subscription.remove();
  }, [refreshPermissions]);

  useEffect(() => {
    if (cameraPermission?.granted === false || microphonePermission?.granted === false) onPermissionLost?.();
  }, [cameraPermission, microphonePermission, onPermissionLost]);

  async function askForPermissions() {
    if (requesting || !mountedRef.current) return;
    setRequesting(true);
    try {
      try {
        await withNativeDialog(requestCameraPermission);
      } catch (error) {
        reportClientFailure({ source: 'recording', phase: 'requestCameraPermission', error });
        // Still ask for microphone access, in the requested order.
      }
      if (!mountedRef.current) return;
      try {
        await withNativeDialog(requestMicrophonePermission);
      } catch (error) {
        reportClientFailure({ source: 'recording', phase: 'requestMicrophonePermission', error });
        // The settings card below explains how to try again.
      }
    } finally {
      if (mountedRef.current) setRequesting(false);
    }
  }

  // Keep CameraView alive until recordAsync settles and its returned URI has been saved.
  if (holdOpen) return <>{children}</>;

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
          We’ll ask to use your camera and microphone so your family can see and hear you. Your Story is saved on this phone.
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
          onPress={() => void Linking.openSettings().catch((error) => reportClientFailure({ source: 'recording', phase: 'openSettings', error }))}
        />
        {canAskAgain && (
          <PlayerButton
            label="Try Again"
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
    ...Tactile?.bookplateCard,
  },
  heading: {
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.inkStrong,
  },
});
