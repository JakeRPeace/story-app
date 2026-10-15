import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import { CameraView } from 'expo-camera';
import { Paths } from 'expo-file-system';
import * as ScreenOrientation from 'expo-screen-orientation';

import { confirmDiscard } from '@/components/confirm';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { createDraft, hydrateLocalStories, rememberPendingRecording, retryPendingTake, discardPendingTake, useLocalStories } from '@/data';
import { PermissionGate } from './permission-gate';
import { canCheckRecordingStorage, maxRecordingFileSize, recordingMinutes, recordingWarning } from './recording-budget';

const DEFAULT_MAX_SECONDS = 30 * 60;
const SAVE_ERROR = "We couldn't save your Story yet.";
const TAKE_ERROR = "That take couldn't be saved. Please record again.";
type PendingTake = { draftId: string; uri: string; durationMs: number; interrupted: boolean };

type CameraRecorderProps = {
  readerId: string;
  bookshelfId: string;
  reuseExistingDraft?: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: (result: { interrupted: boolean }) => void;
};

export function CameraRecorder({ readerId, bookshelfId, reuseExistingDraft, onBusyChange, onSaved }: CameraRecorderProps) {
  const { needsCheck } = useLocalStories();
  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingTake, setPendingTake] = useState<PendingTake | null>(null);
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
    if (mountedRef.current) setCameraReady(false);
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
      if (mountedRef.current) setElapsedMs(Math.min(Date.now() - startedAtRef.current, maxDuration * 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [maxDuration, recording]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background' || !recordingRef.current) return;
      // A kill mid-recording loses the take until segment recording exists (A-06 #1).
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

  async function saveTake(take: PendingTake) {
    if (mountedRef.current) {
      setSaving(true);
      setMessage('');
    }
    try {
      await retryPendingTake();
      hapticSuccess();
      if (mountedRef.current) {
        setPendingTake(null);
        onSaved({ interrupted: take.interrupted });
      }
    } catch {
      if (mountedRef.current) setMessage(SAVE_ERROR);
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  async function retrySave() {
    if (operationRef.current || !pendingTake || !mountedRef.current) return;
    operationRef.current = true;
    onBusyChange(true);
    try {
      await rememberPendingRecording(pendingTake.draftId, pendingTake.uri, pendingTake.durationMs);
      await saveTake(pendingTake);
    } catch {
      if (mountedRef.current) setMessage(SAVE_ERROR);
    } finally {
      operationRef.current = false;
      if (mountedRef.current) onBusyChange(false);
    }
  }

  async function discardTake() {
    if (operationRef.current || !pendingTake || !mountedRef.current || needsCheck) return;
    operationRef.current = true;
    onBusyChange(true);
    try {
      if (await confirmDiscard() && mountedRef.current) {
        // A failed marker write can leave this take only in the recorder's memory.
        await rememberPendingRecording(pendingTake.draftId, pendingTake.uri, pendingTake.durationMs);
        await discardPendingTake();
        hapticLightImpact();
        if (mountedRef.current) {
          setPendingTake(null);
          setMessage('');
        }
      }
    } catch {
      if (mountedRef.current) setMessage(SAVE_ERROR);
    } finally {
      operationRef.current = false;
      if (mountedRef.current) onBusyChange(false);
    }
  }

  async function startRecording() {
    if (operationRef.current || recordingRef.current || saving || pendingTake || !mountedRef.current || needsCheck) return;
    operationRef.current = true;
    onBusyChange(true);
    setMessage('');
    setStorageNote('');
    let began = false;
    try {
      await hydrateLocalStories(); // The launch cache sweep must finish before recording.
      if (!mountedRef.current) return;
      const freeBytes = Paths.availableDiskSpace;
      if (!canCheckRecordingStorage(freeBytes)) {
        setMessage("Can't check storage space right now.");
        return;
      }
      const minutes = recordingMinutes(freeBytes, 1); // Same-volume File.move; see local-store.
      if (minutes === 0) {
        setMessage('Your phone is too full to record right now. Free up some space and try again.');
        return;
      }
      const limit = minutes * 60;
      if (minutes < 30) {
        setStorageNote(`Your phone is almost full. You can record about ${minutes} minutes.`);
      }
      setMaxDuration(limit);

      const draft = await createDraft(readerId, bookshelfId, reuseExistingDraft ? { reuseExistingDraft: true } : undefined);
      await lockCurrentOrientation();
      if (!mountedRef.current) return;
      const camera = cameraRef.current;
      if (!camera) throw new Error('Camera is not ready');

      startedAtRef.current = Date.now();
      interruptedRef.current = false;
      stopIssuedRef.current = false;
      recordingRef.current = true;
      setElapsedMs(0);
      setRecording(true);
      began = true;

      const result = await camera.recordAsync({ maxDuration: limit, maxFileSize: maxRecordingFileSize(limit), codec: 'avc1' });
      const durationMs = Math.max(1, Math.min(Date.now() - startedAtRef.current, limit * 1000));
      const take = result?.uri ? { draftId: draft.id, uri: result.uri, durationMs, interrupted: interruptedRef.current } : null;
      if (take) {
        // Persist the cache reference before React can update or the screen can leave.
        try {
          await rememberPendingRecording(draft.id, take.uri, durationMs);
        } catch {
          if (mountedRef.current) {
            setPendingTake(take);
            setMessage(SAVE_ERROR);
          }
          return;
        }
      }
      recordingRef.current = false;
      if (mountedRef.current) {
        setRecording(false);
        setElapsedMs(durationMs);
      }
      if (!take) {
        if (mountedRef.current) setMessage(TAKE_ERROR);
        return;
      }

      if (mountedRef.current) setPendingTake(take);
      await saveTake(take);
    } catch {
      if (mountedRef.current) setMessage(began ? TAKE_ERROR : 'We could not start the camera. Please try again.');
    } finally {
      recordingRef.current = false;
      if (mountedRef.current) {
        setRecording(false);
        setSaving(false);
      }
      await unlockOrientation();
      operationRef.current = false;
      if (mountedRef.current) onBusyChange(false);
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
  const timeWarning = recording && recordingWarning(maxDuration, elapsedSeconds);
  const recordDisabled = !cameraReady || saving || (!recording && needsCheck);

  return (
    <View style={styles.content}>
      <PermissionGate holdOpen={recording || saving} onPermissionLost={stopForPermissionLoss}>
        {!!storageNote && <ThemedText style={styles.storageNote}>{storageNote}</ThemedText>}
        <View style={styles.preview}>
          <CameraView
            ref={cameraRef}
            mode="video"
            facing="front"
            videoQuality="720p"
            videoBitrate={10_000_000}
            style={styles.camera}
            accessibilityRole="image"
            accessibilityLabel="Camera preview"
            onCameraReady={() => { if (mountedRef.current) setCameraReady(true); }}
            onMountError={() => { if (mountedRef.current) setMessage('We could not open the camera. Please try again.'); }}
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
            {!!timeWarning && <ThemedText style={styles.warning}>{timeWarning}</ThemedText>}
            <ThemedText>Keep the app open while you record.</ThemedText>
          </View>
        )}
        {!pendingTake && (
          <View style={styles.recordControl}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
              disabled={recordDisabled}
              onPress={recording ? confirmStop : () => void startRecording()}
              style={({ pressed }) => [
                styles.recordTarget,
                pressed && !recordDisabled && styles.recordPressed,
                recordDisabled && styles.recordDisabled,
              ]}>
              <View style={styles.recordButton}>
                <View style={recording ? styles.stopMark : styles.recordDot} />
              </View>
            </Pressable>
            <ThemedText style={styles.recordCaption}>{recording ? 'Tap to stop' : 'Tap to start'}</ThemedText>
          </View>
        )}
      </PermissionGate>
      {saving && <ThemedText>Saving your Story…</ThemedText>}
      {!!message && <ThemedText style={styles.error}>{message}</ThemedText>}
      {pendingTake && !saving && <>
        <PlayerButton label="Try saving again" testID="retry-save" variant="onMediaPrimary" disabled={needsCheck} onPress={() => void retrySave()} />
        <PlayerButton label="Discard" variant="destructive" disabled={needsCheck} onPress={() => void discardTake()} />
      </>}
    </View>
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
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderColor: Palette.cardBorder,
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
    backgroundColor: Palette.green,
    borderRadius: Radii.lg,
  },
  recordControl: {
    alignItems: 'center',
    gap: SpacingScale.xs,
  },
  recordTarget: {
    width: SpacingScale.touchTarget + 32,
    height: SpacingScale.touchTarget + 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.recordBerry,
    borderWidth: 3,
    borderColor: Palette.card,
    ...Shadows.button,
  },
  recordDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Palette.card,
  },
  stopMark: {
    width: 22,
    height: 22,
    borderRadius: 3,
    backgroundColor: Palette.card,
  },
  recordCaption: {
    fontSize: 15,
    lineHeight: 22,
    color: Palette.muted,
  },
  recordPressed: {
    opacity: 0.76,
  },
  recordDisabled: {
    opacity: 0.5,
  },
  elapsed: {
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 32,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  storageNote: {
    color: Palette.error,
  },
  warning: {
    color: Palette.error,
    fontFamily: FontFamily.bodySemiBold,
  },
  error: {
    color: Palette.error,
  },
});
