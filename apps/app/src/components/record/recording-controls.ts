export const RECORDING_COUNTDOWN = [3, 2, 1] as const;

export type RecordingClock = {
  completedDurationMs: number;
  segmentStartedAt: number;
  now: number;
  pausedAt: number;
  pausedDurationMs: number;
};

/** Keep the elapsed clock stable through native and segmented pauses. */
export function elapsedRecordingMs({ completedDurationMs, segmentStartedAt, now, pausedAt, pausedDurationMs }: RecordingClock): number {
  const segmentEnd = pausedAt || now;
  const segmentDuration = segmentStartedAt
    ? Math.max(0, segmentEnd - segmentStartedAt - pausedDurationMs)
    : 0;
  return completedDurationMs + segmentDuration;
}

/** Older devices pause by finishing a safe segment and starting another later. */
export function pauseRecordingMode(nativePauseAvailable: boolean): 'native' | 'segmented' {
  return nativePauseAvailable ? 'native' : 'segmented';
}
