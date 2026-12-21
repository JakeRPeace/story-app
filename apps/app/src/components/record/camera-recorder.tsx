import { reportClientFailure } from '@/data/client-failure-reporting';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { CameraView, type CameraType } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import * as ScreenOrientation from 'expo-screen-orientation';

import { confirmDiscard, confirmFinishStory } from '@/components/confirm';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { BreathingHalo, CountdownPop, GentleFloat, MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { FontFamily, Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';
import { createDraft, discardDraft, discardDraftReplacement, hydrateLocalStories, rememberPendingRecording, retryPendingTake, discardPendingTake, useLocalStories } from '@/data';
import { isCameraUploadEnabled } from '@/data/hosted-preview';
import { STORY_MEDIA_MAX_SEGMENTS } from '@/data/story-media';
import { PermissionGate } from './permission-gate';
import { canCheckRecordingStorage, recordingMinutes, recordingSegmentLimits, recordingWarning, RECORDING_VIDEO_BITRATE } from './recording-budget';
import { elapsedRecordingMs, pauseRecordingMode, RECORDING_COUNTDOWN } from './recording-controls';
import type { StoryType } from '@/domain/types';

const DEFAULT_MAX_SECONDS = 30 * 60;
const SAVE_ERROR = "We couldn’t save your Story yet.";
const TAKE_ERROR = "That take couldn’t be saved. Please record again.";
const STORAGE_CHECK_ERROR = "We couldn’t check your phone’s storage. Please try recording again.";
function availableDiskSpace(): number | undefined {
  try { return Paths.availableDiskSpace; } catch { return undefined; }
}
function nowMs(): number {
  return Date.now();
}
type StopReason = 'finish' | 'switch-camera' | 'pause-fallback' | 'interrupted' | 'discard' | null;
type PendingTake = { draftId: string; uri: string; durationMs: number; interrupted: boolean; replaceExistingMedia: boolean };

export type CameraRecorderHandle = {
  /** Stop capture, durably account for its last segment, discard the draft, and resolve. */
  discardAndWait(): Promise<void>;
};

type CameraRecorderProps = {
  readerId: string;
  bookshelfId: string;
  listenerName?: string;
  storyType?: StoryType;
  reuseExistingDraft?: boolean;
  replacementDraftId?: string;
  initialBookshelfIds?: readonly string[];
  onBusyChange: (busy: boolean) => void;
  onCaptureActive: (active: boolean) => void;
  onSaved: (result: { interrupted: boolean }) => void;
};

export const CameraRecorder = forwardRef<CameraRecorderHandle, CameraRecorderProps>(function CameraRecorder(
  { readerId, bookshelfId, listenerName: listenerNameProp, storyType, reuseExistingDraft, replacementDraftId, initialBookshelfIds, onBusyChange, onCaptureActive, onSaved },
  forwardedRef,
) {
  const { needsCheck } = useLocalStories();
  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('front');
  const [cameraReady, setCameraReady] = useState(false);
  const cameraReadyRef = useRef(false);
  const cameraReadyWaiterRef = useRef<(() => void) | null>(null);
  const [recording, setRecording] = useState(false);
  const [captureActive, setCaptureActive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [lastSegment, setLastSegment] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingTake, setPendingTake] = useState<PendingTake | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [maxDuration, setMaxDuration] = useState(DEFAULT_MAX_SECONDS);
  const [storageNote, setStorageNote] = useState('');
  const [message, setMessage] = useState('');
  const [showTips, setShowTips] = useState(false);
  const [portraitTipDismissed, setPortraitTipDismissed] = useState(false);
  const [isPortrait, setIsPortrait] = useState(true);
  const recordingRef = useRef(false);
  const captureActiveRef = useRef(false);
  const operationRef = useRef(false);
  const stopIssuedRef = useRef(false);
  const stopReasonRef = useRef<StopReason>(null);
  const interruptedRef = useRef(false);
  const discardRequestedRef = useRef(false);
  const mountedRef = useRef(true);
  const startedAtRef = useRef(0);
  const pausedAtRef = useRef(0);
  const pausedDurationRef = useRef(0);
  const completedDurationRef = useRef(0);
  const resumeWaiterRef = useRef<(() => void) | null>(null);
  const discardWaitersRef = useRef<{ resolve: () => void; reject: (error: unknown) => void }[]>([]);
  const discardSucceededRef = useRef(false);
  const [toggleRecordingAsyncAvailable, setToggleRecordingAsyncAvailable] = useState(false);

  const setCaptureState = useCallback((active: boolean) => {
    captureActiveRef.current = active;
    if (mountedRef.current) setCaptureActive(active);
    onCaptureActive(active);
  }, [onCaptureActive]);

  const unlockOrientation = useCallback(async () => {
    try {
      await ScreenOrientation.unlockAsync();
    } catch {
      // Orientation locking is optional on some devices.
    }
  }, []);

  const requestStop = useCallback((reason: StopReason) => {
    if (reason) stopReasonRef.current = reason;
    if (!recordingRef.current || stopIssuedRef.current) return;
    stopIssuedRef.current = true;
    cameraRef.current?.stopRecording();
  }, []);

  const markCameraReady = useCallback(() => {
    cameraReadyRef.current = true;
    let canToggleRecording = false;
    try {
      canToggleRecording = cameraRef.current?.getSupportedFeatures().toggleRecordingAsyncAvailable === true;
    } catch {
      canToggleRecording = false;
    }
    if (mountedRef.current) {
      setCameraReady(true);
      setToggleRecordingAsyncAvailable(canToggleRecording);
    }
    cameraReadyWaiterRef.current?.();
    cameraReadyWaiterRef.current = null;
  }, []);

  const waitForCameraReady = useCallback(() => {
    if (cameraReadyRef.current) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cameraReadyWaiterRef.current = null;
        reject(new Error('Camera is not ready'));
      }, 15000);
      cameraReadyWaiterRef.current = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
  }, []);

  const changeFacing = useCallback(async () => {
    cameraReadyRef.current = false;
    if (mountedRef.current) {
      setCameraReady(false);
      setToggleRecordingAsyncAvailable(false);
    }
    const ready = waitForCameraReady();
    setFacing((current) => current === 'front' ? 'back' : 'front');
    await ready;
  }, [waitForCameraReady]);

  const stopForPermissionLoss = useCallback(() => {
    cameraReadyRef.current = false;
    if (mountedRef.current) {
      setCameraReady(false);
      setToggleRecordingAsyncAvailable(false);
    }
    if (!captureActiveRef.current) return;
    interruptedRef.current = true;
    requestStop('interrupted');
    resumeWaiterRef.current?.();
  }, [requestStop]);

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
    mountedRef.current = true;
    const updatePortrait = (orientation: ScreenOrientation.Orientation) => {
      if (mountedRef.current) setIsPortrait(
        orientation === ScreenOrientation.Orientation.PORTRAIT_UP || orientation === ScreenOrientation.Orientation.PORTRAIT_DOWN,
      );
    };
    void ScreenOrientation.getOrientationAsync().then(updatePortrait).catch(() => {});
    const orientationSubscription = ScreenOrientation.addOrientationChangeListener(({ orientationInfo }) => {
      updatePortrait(orientationInfo.orientation);
    });
    return () => {
      mountedRef.current = false;
      orientationSubscription.remove();
      interruptedRef.current = true;
      requestStop('interrupted');
      resumeWaiterRef.current?.();
      void unlockOrientation();
    };
  }, [requestStop, unlockOrientation]);

  useEffect(() => {
    if (!captureActive) return;
    const timer = setInterval(() => {
      if (!mountedRef.current) return;
      setElapsedMs(Math.min(elapsedRecordingMs({
        completedDurationMs: completedDurationRef.current,
        segmentStartedAt: startedAtRef.current,
        now: Date.now(),
        pausedAt: pausedAtRef.current,
        pausedDurationMs: pausedDurationRef.current,
      }), maxDuration * 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [captureActive, maxDuration]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background' || !captureActiveRef.current) return;
      // A force-quit before the take becomes durable is still best effort.
      interruptedRef.current = true;
      requestStop('interrupted');
      resumeWaiterRef.current?.();
    });
    return () => subscription.remove();
  }, [requestStop]);

  useImperativeHandle(forwardedRef, () => ({
    discardAndWait() {
      if (!captureActiveRef.current && !operationRef.current) return Promise.resolve();
      discardRequestedRef.current = true;
      discardSucceededRef.current = false;
      const promise = new Promise<void>((resolve, reject) => discardWaitersRef.current.push({ resolve, reject }));
      requestStop('discard');
      resumeWaiterRef.current?.();
      return promise;
    },
  }), [requestStop]);

  async function saveSegment(draftId: string, uri: string, durationMs: number, replaceExistingMedia: boolean) {
    if (mountedRef.current) setSaving(true);
    try {
      await rememberPendingRecording(draftId, uri, durationMs, { replaceExistingMedia });
      await retryPendingTake();
      hapticSuccess();
      if (mountedRef.current) setPendingTake(null);
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  async function retrySave() {
    if (operationRef.current || !pendingTake || !mountedRef.current) return;
    operationRef.current = true;
    onBusyChange(true);
    try {
      await rememberPendingRecording(pendingTake.draftId, pendingTake.uri, pendingTake.durationMs, {
        replaceExistingMedia: pendingTake.replaceExistingMedia,
      });
      await retryPendingTake();
      setPendingTake(null);
      setMessage('');
      onSaved({ interrupted: pendingTake.interrupted });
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
        await rememberPendingRecording(pendingTake.draftId, pendingTake.uri, pendingTake.durationMs, {
          replaceExistingMedia: pendingTake.replaceExistingMedia,
        });
        await discardPendingTake();
        hapticLightImpact();
        setPendingTake(null);
        setMessage('');
      }
    } catch {
      if (mountedRef.current) setMessage(SAVE_ERROR);
    } finally {
      operationRef.current = false;
      if (mountedRef.current) onBusyChange(false);
    }
  }

  async function startRecording() {
    if (operationRef.current || captureActiveRef.current || saving || pendingTake || !mountedRef.current || needsCheck) return;
    operationRef.current = true;
    onBusyChange(true);
    setCaptureState(true);
    discardRequestedRef.current = false;
    interruptedRef.current = false;
    setMessage('');
    setStorageNote('');
    let draft: Awaited<ReturnType<typeof createDraft>> | undefined;
    let unsavedSegment = false;
    let savedBytes = 0;
    let savedSegments = 0;
    const segmentLimit = isCameraUploadEnabled() ? STORY_MEDIA_MAX_SEGMENTS : Infinity;
    try {
      await hydrateLocalStories();
      if (!mountedRef.current) return;
      const freeBytes = availableDiskSpace();
      if (!canCheckRecordingStorage(freeBytes)) {
        setMessage(STORAGE_CHECK_ERROR);
        return;
      }
      const minutes = recordingMinutes(freeBytes, 1);
      if (minutes === 0) {
        setMessage('Your phone is too full to record right now. Free up some space and try again.');
        return;
      }
      const limit = minutes * 60;
      if (minutes < 30) setStorageNote(`Your phone is almost full. You can record about ${minutes} minutes.`);
      setMaxDuration(limit);
      draft = await createDraft(readerId, bookshelfId, { reuseExistingDraft, replacementDraftId, selectedBookshelfIds: initialBookshelfIds });
      completedDurationRef.current = 0;
      setElapsedMs(0);
      await lockCurrentOrientation();
      await waitForCameraReady();

      for (const seconds of RECORDING_COUNTDOWN) {
        if (discardRequestedRef.current || interruptedRef.current) break;
        setCountdown(seconds);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      setCountdown(null);
      if (discardRequestedRef.current) {
        await discardCurrentDraft(draft.id);
        return;
      }
      if (interruptedRef.current) return;

      let replaceSavedTake = !!reuseExistingDraft && !!draft.media;
      while (mountedRef.current && !discardRequestedRef.current && !interruptedRef.current) {
        if (savedSegments >= segmentLimit) break;
        await waitForCameraReady();
        if (discardRequestedRef.current || interruptedRef.current || !mountedRef.current) break;
        // Use this take's local limit; state updates do not change this async closure.
        const segmentFreeBytes = availableDiskSpace();
        const segmentLimits = recordingSegmentLimits(limit, completedDurationRef.current, savedBytes, segmentFreeBytes);
        if (!segmentLimits) {
          interruptedRef.current = true;
          setStorageNote(!canCheckRecordingStorage(segmentFreeBytes) || !Number.isFinite(savedBytes)
            ? STORAGE_CHECK_ERROR : 'Your phone is too full to keep recording.');
          break;
        }
        const camera = cameraRef.current;
        if (!camera) throw new Error('Camera is not ready');

        stopIssuedRef.current = false;
        stopReasonRef.current = null;
        pausedAtRef.current = 0;
        pausedDurationRef.current = 0;
        startedAtRef.current = nowMs();
        recordingRef.current = true;
        setLastSegment(savedSegments + 1 === segmentLimit);
        setRecording(true);
        setPaused(false);

        let result: { uri: string; codec?: string } | undefined;
        try {
          result = await camera.recordAsync({
            ...segmentLimits,
            codec: 'avc1',
          });
        } finally {
          recordingRef.current = false;
          if (mountedRef.current) setRecording(false);
        }

        const endAt = pausedAtRef.current || nowMs();
        const durationMs = Math.max(1, Math.min(endAt - startedAtRef.current - pausedDurationRef.current, segmentLimits.maxDuration * 1000));
        completedDurationRef.current += durationMs;
        startedAtRef.current = 0;
        if (mountedRef.current) setElapsedMs(Math.min(completedDurationRef.current, limit * 1000));

        if (result?.uri) {
          try {
            // The cache file moves during save. Read its actual size first; if
            // metadata is unavailable, save the take but allow no more capture.
            let segmentBytes = Number.NaN;
            try { segmentBytes = new File(result.uri).size; } catch { /* Fail closed after saving. */ }
            await saveSegment(draft.id, result.uri, durationMs, replaceSavedTake);
            savedBytes += Number.isFinite(segmentBytes) && segmentBytes > 0 ? segmentBytes : Number.NaN;
            replaceSavedTake = false;
            savedSegments++;
          } catch (error) {
            reportClientFailure({ source: 'recording', phase: 'saveSegment', error });
            unsavedSegment = true;
            if (mountedRef.current) {
              setPendingTake({
                draftId: draft.id,
                uri: result.uri,
                durationMs,
                interrupted: interruptedRef.current,
                replaceExistingMedia: replaceSavedTake,
              });
              setMessage(SAVE_ERROR);
            }
            break;
          }
        } else if (stopReasonRef.current !== 'discard') {
          if (savedSegments > 0) interruptedRef.current = true;
          else if (mountedRef.current) setMessage(TAKE_ERROR);
          break;
        }

        // Lifecycle/leave events may arrive while the segment is being saved.
        const reason = stopReasonRef.current;
        if (discardRequestedRef.current || reason === 'discard') {
          await discardCurrentDraft(draft.id);
          return;
        }
        if (interruptedRef.current || !mountedRef.current) break;
        if (reason === 'switch-camera') {
          await changeFacing();
          continue;
        }
        if (reason === 'pause-fallback') {
          setPaused(true);
          await new Promise<void>((resolve) => { resumeWaiterRef.current = resolve; });
          resumeWaiterRef.current = null;
          const resumeReason = stopReasonRef.current;
          if (discardRequestedRef.current || resumeReason === 'discard') {
            await discardCurrentDraft(draft.id);
            return;
          }
          setPaused(false);
          if (resumeReason === 'finish' || resumeReason === 'interrupted') {
            interruptedRef.current ||= resumeReason === 'interrupted';
            break;
          }
          if (resumeReason === 'switch-camera') await changeFacing();
          stopReasonRef.current = null;
          continue;
        }
        if (reason === 'interrupted') interruptedRef.current = true;
        break;
      }

      if (discardRequestedRef.current) {
        await discardCurrentDraft(draft.id);
        return;
      }
      if (savedSegments > 0 && !unsavedSegment && mountedRef.current) onSaved({ interrupted: interruptedRef.current });
      else if (!unsavedSegment && !interruptedRef.current && mountedRef.current) setMessage(TAKE_ERROR);
    } catch (error) {
      reportClientFailure({ source: 'recording', phase: 'capture', error });
      if (savedSegments > 0 && !unsavedSegment && !discardRequestedRef.current && mountedRef.current) {
        onSaved({ interrupted: true });
      } else if (mountedRef.current) setMessage(draft ? TAKE_ERROR : 'We could not start the camera. Please try again.');
    } finally {
      recordingRef.current = false;
      if (mountedRef.current) {
        setRecording(false);
        setPaused(false);
        setCountdown(null);
        setLastSegment(false);
        setSaving(false);
      }
      await unlockOrientation();
      if (discardRequestedRef.current && !discardSucceededRef.current) {
        if (draft && !needsCheck) {
          try { await discardCurrentDraft(draft.id); }
          catch (error) { reportClientFailure({ source: 'recording', phase: 'discardDraft', error }); /* Keep the Reader on the current screen. */ }
        } else if (!draft) {
          discardSucceededRef.current = true;
        }
      }
      operationRef.current = false;
      setCaptureState(false);
      if (mountedRef.current) onBusyChange(false);
      const waiters = discardWaitersRef.current.splice(0);
      waiters.forEach(({ resolve, reject }) => {
        if (discardSucceededRef.current) resolve();
        else reject(new Error('We could not discard this Story yet.'));
      });
    }
  }

  async function discardCurrentDraft(draftId: string) {
    await discardPendingTake();
    if (reuseExistingDraft) {
      await discardDraftReplacement(draftId);
    } else {
      try {
        await discardDraft(draftId);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'Draft unavailable')) throw error;
      }
    }
    hapticLightImpact();
    discardSucceededRef.current = true;
  }

  async function finish() {
    if (!await confirmFinishStory()) return;
    requestStop('finish');
    resumeWaiterRef.current?.();
  }

  async function pauseOrResume() {
    if (recordingRef.current) {
      if (pauseRecordingMode(toggleRecordingAsyncAvailable) === 'native' && cameraRef.current) {
        try {
          await cameraRef.current.toggleRecordingAsync();
          if (paused) {
            pausedDurationRef.current += Date.now() - pausedAtRef.current;
            pausedAtRef.current = 0;
            setPaused(false);
          } else {
            pausedAtRef.current = Date.now();
            setPaused(true);
          }
        } catch (error) {
          reportClientFailure({ source: 'recording', phase: 'pause', error });
          setMessage('Pause is not available right now.');
        }
      } else {
        requestStop('pause-fallback');
      }
      return;
    }
    if (paused) {
      stopReasonRef.current = null;
      setPaused(false);
      resumeWaiterRef.current?.();
    }
  }

  async function switchCamera() {
    if (!captureActiveRef.current) {
      await changeFacing().catch((error) => { reportClientFailure({ source: 'recording', phase: 'switchCamera', error }); setMessage('We could not switch cameras. Please try again.'); });
      return;
    }
    if (recordingRef.current) {
      requestStop('switch-camera');
      return;
    }
    if (paused) {
      stopReasonRef.current = 'switch-camera';
      resumeWaiterRef.current?.();
    }
  }

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const remainingSeconds = Math.max(0, maxDuration - elapsedSeconds);
  const timeWarning = recording && recordingWarning(maxDuration, elapsedSeconds);
  const showSetup = !captureActive && !pendingTake;
  const hudFlipDisabled = saving || countdown !== null || (captureActive ? (lastSegment || (!recording && !paused)) : (!cameraReady || needsCheck));
  const listenerName = listenerNameProp?.trim() || 'Your listener';
  const bookReading = storyType === 'book-reading';
  const instructions = bookReading
    ? `Hold your book however feels natural. We recommend turning your phone sideways so ${listenerName} can see both you and the pages.`
    : `Find a cozy spot and share it however feels natural. ${listenerName} will love seeing and hearing you.`;

  return (
    <View style={styles.content}>
      <PermissionGate holdOpen={captureActive || saving} onPermissionLost={stopForPermissionLoss}>
        {showSetup && (
          <View style={styles.setupCard}>
            <ThemedText type="subtitle" accessibilityRole="header">Ready for story time?</ThemedText>
            <GentleFloat amplitude={2.5}>
              <GardenArtwork variant="reading-nook" style={styles.setupArtwork} />
            </GentleFloat>
            <ThemedText>{instructions}</ThemedText>
            <PlayerButton
              label="Switch camera"
              testID="setup-switch-camera"
              disabled={!cameraReady || needsCheck}
              onPress={() => void switchCamera()}
            />
            {isPortrait && bookReading && !portraitTipDismissed && (
              <View style={styles.tipNotice}>
                <ThemedText>Tip: Turn your phone sideways so the book and your face are easier to see.</ThemedText>
                <PlayerButton label="Dismiss" variant="tertiary" onPress={() => setPortraitTipDismissed(true)} />
              </View>
            )}
            <PlayerButton
              label={showTips ? 'Hide recording tips' : 'A few tips for recording'}
              variant="tertiary"
              onPress={() => setShowTips((show) => !show)}
            />
            {showTips && (
              <StoryReveal distance={6} duration={240} style={styles.tipsList}>
                {bookReading ? (
                  <>
                    <ThemedText type="smallBold">Turn your phone sideways — Landscape makes it easier to see you and the book.</ThemedText>
                    <ThemedText type="smallBold">Hold the book naturally — Don’t worry about keeping it perfectly framed.</ThemedText>
                    <ThemedText type="smallBold">Find a cozy, well-lit spot — Natural light works beautifully.</ThemedText>
                    <ThemedText type="smallBold">Find somewhere quiet — Your voice is the most important part.</ThemedText>
                    <ThemedText>Most importantly, be yourself. {listenerName} will love hearing your voice.</ThemedText>
                  </>
                ) : (
                  <>
                    <ThemedText type="smallBold">Find a cozy, well-lit spot — Natural light works beautifully.</ThemedText>
                    <ThemedText type="smallBold">Find somewhere quiet — Your voice is the most important part.</ThemedText>
                    <ThemedText>Most importantly, be yourself. {listenerName} will love hearing your voice.</ThemedText>
                  </>
                )}
                <PlayerButton
                  label={bookReading ? 'Got it — let’s read!' : 'Got it — let’s share!'}
                  variant="onMediaSecondary"
                  onPress={() => setShowTips(false)}
                />
              </StoryReveal>
            )}
            <PlayerButton
              label="Start Recording"
              testID="start-recording"
              variant="onMediaPrimary"
              disabled={!cameraReady || needsCheck}
              onPress={() => void startRecording()}
            />
          </View>
        )}
        {!!storageNote && <ThemedText style={styles.storageNote}>{storageNote}</ThemedText>}
        <View style={styles.preview}>
          <View style={styles.cameraWrap} pointerEvents="none">
            <CameraView
              key={facing}
              ref={cameraRef}
              mode="video"
              facing={facing}
              videoQuality="720p"
              videoBitrate={RECORDING_VIDEO_BITRATE}
              style={styles.camera}
              accessibilityRole="image"
              accessibilityLabel="Camera preview"
              onCameraReady={markCameraReady}
              onMountError={() => { if (mountedRef.current) setMessage('We could not open the camera. Please try again.'); }}
            />
          </View>
          {!cameraReady && (
            <View style={styles.loading} pointerEvents="none">
              <ThemedText>Getting the camera ready…</ThemedText>
            </View>
          )}
          {countdown !== null && (
            <View style={styles.countdownOverlay} pointerEvents="none" accessibilityLiveRegion="assertive">
              <CountdownPop key={countdown}>
                <ThemedText type="title" testID="recording-countdown" style={styles.countdownText}>{countdown}</ThemedText>
              </CountdownPop>
            </View>
          )}
          <Pressable
            testID="hud-flip-camera"
            accessibilityRole="button"
            accessibilityLabel="Switch camera"
            accessibilityState={{ disabled: hudFlipDisabled }}
            disabled={hudFlipDisabled}
            onPress={() => void switchCamera()}
            style={({ pressed }) => [styles.hudFlipButton, pressed && !hudFlipDisabled && styles.hudFlipPressed, hudFlipDisabled && styles.hudFlipDisabled]}>
            <View style={styles.hudFlipIcon} pointerEvents="none">
              <GardenArtwork variant="icon-camera-flip" color={Palette.playerInk} />
            </View>
          </Pressable>
          {captureActive && (
            <>
              <View style={styles.hudPill} pointerEvents="none">
                <BreathingHalo
                  active={!paused}
                  color={paused ? Palette.chestnut : Palette.recordBerry}
                  size={12}
                />
                <ThemedText testID="recording-indicator" accessibilityLiveRegion="polite" style={styles.hudIndicator}>
                  {paused ? '● Paused' : '● Recording'}
                </ThemedText>
                <ThemedText testID="record-elapsed" style={styles.hudElapsed}>
                  {formatTime(elapsedSeconds)}
                </ThemedText>
                <ThemedText style={styles.hudRemaining}>
                  {formatTime(remainingSeconds)} left
                </ThemedText>
              </View>
              {(!!timeWarning || lastSegment) && (
                <View style={styles.hudNoticePill} pointerEvents="none">
                  {!!timeWarning && <ThemedText style={styles.hudWarning}>{timeWarning}</ThemedText>}
                  {lastSegment && (
                    <ThemedText style={styles.hudNoticeText}>{toggleRecordingAsyncAvailable
                      ? 'You can keep recording, but you can’t switch cameras again for this Story.'
                      : 'You can keep recording, but you can’t pause or switch cameras again for this Story.'}</ThemedText>
                  )}
                </View>
              )}
            </>
          )}
        </View>
        {captureActive && (
          <>
            <View style={styles.controlsBar}>
              <PlayerButton
                label={paused ? 'Resume' : 'Pause'}
                testID={paused ? 'resume-recording' : 'pause-recording'}
                variant="onMediaSecondary"
                pill
                disabled={(!recording && !paused) || (lastSegment && !toggleRecordingAsyncAvailable)}
                onPress={() => void pauseOrResume()}
              />
              <RecordStopShutter
                label="Stop"
                testID="stop-recording"
                disabled={(!recording && !paused) || saving}
                onPress={() => void finish()}
              />
              <PlayerButton
                label="Switch camera"
                testID="switch-camera"
                variant="onMediaSecondary"
                pill
                disabled={lastSegment || saving || countdown !== null || (!recording && !paused)}
                onPress={() => void switchCamera()}
              />
            </View>
            <ThemedText type="small" style={styles.recordCaption}>Keep the app open while you record.</ThemedText>
          </>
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
});

function RecordStopShutter({
  label,
  testID,
  disabled,
  onPress,
}: {
  label: string;
  testID: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const spring = usePressSpring({ scaleTo: 0.92, translateY: 1.5, disabled });
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}
      style={styles.shutterTarget}>
      <MotionView style={[styles.shutterFace, disabled && styles.shutterDisabled, spring.animatedStyle]}>
        <View style={styles.shutterSquare} pointerEvents="none" />
      </MotionView>
    </Pressable>
  );
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  content: { width: '100%', gap: SpacingScale.lg },
  setupCard: {
    ...Tactile?.bookplateCard,
    gap: SpacingScale.md,
    padding: SpacingScale.lg + 4,
  },
  setupArtwork: {
    width: '100%',
    maxWidth: 268,
    height: 132,
    alignSelf: 'center',
    marginVertical: -SpacingScale.xs,
  },
  tipsList: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md + 2,
    backgroundColor: Palette.meadowTint,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderRadius: Radii.lg,
  },
  tipNotice: {
    gap: SpacingScale.xs,
    padding: SpacingScale.md,
    backgroundColor: Palette.vellum,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.chestnut,
    borderRadius: Radii.lg,
  },
  preview: {
    width: '100%',
    height: 360,
    position: 'relative',
    overflow: 'hidden',
    borderRadius: Radii.viewfinder,
    borderWidth: 6,
    borderColor: Palette.card,
    backgroundColor: Palette.playerChrome,
    ...Shadows?.floating,
  },
  cameraWrap: { flex: 1 },
  camera: { flex: 1 },
  hudFlipButton: {
    position: 'absolute',
    top: SpacingScale.md,
    right: SpacingScale.md,
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.playerPanel,
    borderWidth: 1,
    borderColor: 'rgba(249, 245, 236, 0.22)',
  },
  hudFlipPressed: {
    opacity: 0.85,
  },
  hudFlipDisabled: {
    opacity: 0.45,
  },
  hudFlipIcon: {
    width: 20,
    height: 20,
  },
  loading: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', backgroundColor: Palette.parchment },
  countdownOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(43, 38, 32, 0.52)' },
  countdownText: { color: Palette.card, fontSize: 72, lineHeight: 88 },
  hudPill: {
    position: 'absolute',
    top: SpacingScale.md,
    left: SpacingScale.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
    paddingHorizontal: SpacingScale.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.playerPanel,
    borderWidth: 1,
    borderColor: 'rgba(249, 245, 236, 0.18)',
  },
  hudIndicator: {
    color: Palette.playerInk,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 13,
    lineHeight: 16,
  },
  hudElapsed: {
    color: Palette.playerInk,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 13,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  hudRemaining: {
    color: Palette.playerMuted,
    fontFamily: FontFamily.body,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  hudNoticePill: {
    position: 'absolute',
    bottom: SpacingScale.md,
    left: SpacingScale.md,
    right: SpacingScale.md,
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs + 2,
    borderRadius: Radii.lg,
    backgroundColor: Palette.playerPanel,
    alignItems: 'center',
    gap: 2,
  },
  hudWarning: {
    color: Palette.card,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  hudNoticeText: {
    color: Palette.playerMuted,
    fontFamily: FontFamily.body,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  controlsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.sm,
    paddingVertical: SpacingScale.sm + 2,
    paddingHorizontal: SpacingScale.md + 2,
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelEdge,
    borderRadius: Radii.pill,
    ...Shadows?.card,
  },
  shutterTarget: {
    width: 62,
    height: 62,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterFace: {
    width: 58,
    height: 58,
    borderRadius: Radii.pill,
    backgroundColor: Palette.recordBerry,
    borderWidth: 3,
    borderColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows?.button,
  },
  shutterDisabled: {
    opacity: 0.48,
  },
  shutterSquare: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: Palette.card,
  },
  recordCaption: {
    color: Palette.muted,
    fontFamily: FontFamily.body,
    textAlign: 'center',
  },
  storageNote: { color: Palette.errorInk },
  error: { color: Palette.errorInk },
});
