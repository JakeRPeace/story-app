import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet, View } from 'react-native';
import { CameraView } from 'expo-camera';
import { Paths } from 'expo-file-system';
import * as ScreenOrientation from 'expo-screen-orientation';

import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { createDraft, saveDraftClip } from '@/data';
import { PermissionGate } from './permission-gate';

const DEFAULT_MAX_SECONDS = 30 * 60;
const LOW_STORAGE_BYTES = 1_500_000_000;
const RECORDING_BYTES_PER_SECOND = 2_500_000 / 8;
const SAVE_ERROR = "That recording couldn't be saved. Please record again.";

type CameraRecorderProps = {
  readerId: string;
  bookshelfId: string;
  reuseExistingDraft?: boolean;
  onSaved: (result: { interrupted: boolean }) => void;
};

export function CameraRecorder({ readerId, bookshelfId, reuseExistingDraft, onSaved }: CameraRecorderProps) {
  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [maxDuration, setMaxDuration] = useState(DEFAULT_MAX_SECONDS);
  const [storageNote, setStorageNote] = useState('');
  const [message, setMessage] = useState('');
  const recordingRef = useRef(false);
  const operationRef = useRef(false);
  const stopIssuedRef = useRef(false);
  const interruptedRef = useRef(false);
  const mountedRef = useRef(true);
  const startedAtRef = useRef(0);

  const unlockOrientation = useCallback(async () => {
    try {
      await ScreenOrientation.unlockAsync();
    } catch {
      // Orientation locking is optional on some devices.
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (!recordingRef.current || stopIssuedRef.current) return;
    stopIssuedRef.current = true;
    cameraRef.current?.stopRecording();
  }, []);

  const stopForPermissionLoss = useCallback(() => {
    if (!recordingRef.current) return;
    interruptedRef.current = true;
    stopRecording();
  }, [stopRecording]);

  const lockCurrentOrientation = useCallback(async () => {
    try {
      const orientation = await ScreenOrientation.getOrientationAsync();
      const lockByOrientation: Partial<Record<ScreenOrientation.Orientation, ScreenOrientation.OrientationLock>> = {
        [ScreenOrientation.Orientation.PORTRAIT_UP]: ScreenOrientation.OrientationLock.PORTRAIT_UP,
        [ScreenOrientation.Orientation.PORTRAIT_DOWN]: ScreenOrientation.OrientationLock.PORTRAIT_DOWN,
        [ScreenOrientation.Orientation.LANDSCAPE_LEFT]: ScreenOrientation.OrientationLock.LANDSCAPE_LEFT,
        [ScreenOrientation.Orientation.LANDSCAPE_RIGHT]: ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT,
      };
      const lock = lockByOrientation[orientation];
      if (lock !== undefined) await ScreenOrientation.lockAsync(lock);
    } catch {
      // Keep recording if this device cannot lock its orientation.
    }
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      setElapsedMs(Math.min(Date.now() - startedAtRef.current, maxDuration * 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [maxDuration, recording]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' || !recordingRef.current) return;
      interruptedRef.current = true;
      stopRecording();
    });
    return () => subscription.remove();
  }, [stopRecording]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRecording();
      void unlockOrientation();
    };
  }, [stopRecording, unlockOrientation]);

  async function startRecording() {
    if (operationRef.current || recordingRef.current || saving) return;
    operationRef.current = true;
    setMessage('');
    setStorageNote('');
    let began = false;
    try {
      let limit = DEFAULT_MAX_SECONDS;
      const freeBytes = Paths.availableDiskSpace;
      if (Number.isFinite(freeBytes) && freeBytes < LOW_STORAGE_BYTES) {
        const minutes = Math.max(1, Math.floor(freeBytes / RECORDING_BYTES_PER_SECOND / 60));
        limit = Math.min(DEFAULT_MAX_SECONDS, minutes * 60);
        setStorageNote(`Your phone is almost full. You can record about ${minutes} minutes.`);
      }
      setMaxDuration(limit);

      const draft = await createDraft(
        readerId,
        bookshelfId,
        reuseExistingDraft ? { reuseExistingDraft: true } : undefined,
      );
      if (!mountedRef.current) return;

      await lockCurrentOrientation();
      const camera = cameraRef.current;
      if (!camera) throw new Error('Camera is not ready');

      startedAtRef.current = Date.now();
      interruptedRef.current = false;
      stopIssuedRef.current = false;
      recordingRef.current = true;
      setElapsedMs(0);
      setRecording(true);
      began = true;

      const result = await camera.recordAsync({ maxDuration: limit });
      recordingRef.current = false;
      const durationMs = Math.max(1, Math.min(Date.now() - startedAtRef.current, limit * 1000));
      if (mountedRef.current) {
        setRecording(false);
        setElapsedMs(durationMs);
      }
      if (!result?.uri) {
        if (mountedRef.current) setMessage(SAVE_ERROR);
        return;
      }

      if (mountedRef.current) setSaving(true);
      await saveDraftClip(draft.id, { sourceUri: result.uri }, durationMs);
      await unlockOrientation();
      onSaved({ interrupted: interruptedRef.current });
    } catch {
      if (mountedRef.current) setMessage(began ? SAVE_ERROR : 'We could not start the camera. Please try again.');
    } finally {
      recordingRef.current = false;
      if (mountedRef.current) {
        setRecording(false);
        setSaving(false);
      }
      operationRef.current = false;
      await unlockOrientation();
    }
  }

  function confirmStop() {
    Alert.alert('Finish your Story?', undefined, [
      { text: 'Keep Recording', style: 'cancel' },
      { text: 'Finish Story', onPress: stopRecording },
    ]);
  }

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const remainingSeconds = Math.max(0, maxDuration - elapsedSeconds);
  const showTimeWarning = recording && remainingSeconds <= 5 * 60;

  return (
    <PermissionGate onPermissionLost={stopForPermissionLoss}>
      <View style={styles.content}>
        {!!storageNote && <ThemedText style={styles.storageNote}>{storageNote}</ThemedText>}
        <View style={styles.preview}>
          <CameraView
            ref={cameraRef}
            mode="video"
            facing="front"
            videoQuality="720p"
            style={styles.camera}
            onCameraReady={() => setCameraReady(true)}
            onMountError={() => setMessage('We could not open the camera. Please try again.')}
          />
          {!cameraReady && (
            <View style={styles.loading} pointerEvents="none">
              <ThemedText>Getting the camera ready…</ThemedText>
            </View>
          )}
        </View>
        {recording && (
          <View style={styles.timer}>
            <ThemedText testID="record-elapsed" style={styles.elapsed}>
              {formatTime(elapsedSeconds)}
            </ThemedText>
            <ThemedText>{formatTime(remainingSeconds)} remaining</ThemedText>
            {showTimeWarning && <ThemedText style={styles.warning}>5 minutes left</ThemedText>}
            <ThemedText>Keep the app open while you record.</ThemedText>
          </View>
        )}
        {saving && <ThemedText>Saving your Story…</ThemedText>}
        {!!message && <ThemedText style={styles.error}>{message}</ThemedText>}
        <PlayerButton
          label={recording ? 'Stop' : 'Start recording'}
          variant="onMediaPrimary"
          disabled={!cameraReady || saving}
          onPress={recording ? confirmStop : () => void startRecording()}
        />
      </View>
    </PermissionGate>
  );
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    gap: SpacingScale.md,
  },
  preview: {
    width: '100%',
    height: 400,
    overflow: 'hidden',
    borderRadius: Radii.lg,
    backgroundColor: Palette.playerChrome,
  },
  camera: {
    flex: 1,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Palette.page,
  },
  timer: {
    alignItems: 'center',
    gap: SpacingScale.xs,
    padding: SpacingScale.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.green,
  },
  elapsed: {
    fontFamily: FontFamily.sansSemiBold,
    fontSize: 32,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  storageNote: {
    color: Palette.error,
  },
  warning: {
    color: Palette.error,
    fontFamily: FontFamily.sansSemiBold,
  },
  error: {
    color: Palette.error,
  },
});
