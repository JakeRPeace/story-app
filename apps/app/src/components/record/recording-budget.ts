/** Requested 720p capture bitrate (Jake, 2026-12-03: lowered from 10 Mbps to keep 30 minute uploads near 1 GB). */
export const RECORDING_VIDEO_BITRATE = 4_000_000;

/** Video + 128 kbps audio with 10% headroom, rounded up per minute. */
export const RECORDING_BYTES_PER_MINUTE = Math.ceil((RECORDING_VIDEO_BITRATE + 128_000) / 8 * 60 * 1.1);
const RESERVED_FREE_BYTES = 200_000_000;

export function canCheckRecordingStorage(freeBytes: number | undefined): freeBytes is number {
  return freeBytes !== undefined && Number.isFinite(freeBytes);
}

/** Leave a fixed 200 MB reserve for the phone. */
export function recordingMinutes(freeBytes: number | undefined, factor: 1 | 2): number {
  // Unknown storage must fail closed so recording cannot consume the reserve.
  if (!canCheckRecordingStorage(freeBytes)) return 0;
  return Math.max(0, Math.min(30, Math.floor((freeBytes - RESERVED_FREE_BYTES) / (RECORDING_BYTES_PER_MINUTE * factor))));
}

/** Match the budget rate so a full-length take stays within its allocated bytes. */
export function maxRecordingFileSize(seconds: number): number {
  return Math.ceil(RECORDING_BYTES_PER_MINUTE * seconds / 60);
}

/** Bound every segment by both the take's unused budget and current free space. */
export function recordingSegmentLimits(limitSeconds: number, completedDurationMs: number, savedBytes: number, freeBytes: number | undefined) {
  if (!canCheckRecordingStorage(freeBytes) || !Number.isFinite(savedBytes) || savedBytes < 0) return;
  const remainingSeconds = Math.max(0, Math.floor(limitSeconds - completedDurationMs / 1000));
  const maxFileSize = Math.floor(Math.min(
    maxRecordingFileSize(remainingSeconds),
    maxRecordingFileSize(limitSeconds) - savedBytes,
    freeBytes - RESERVED_FREE_BYTES,
  ));
  const maxDuration = Math.min(remainingSeconds, Math.floor(maxFileSize * 60 / RECORDING_BYTES_PER_MINUTE));
  // Never pass zero to the camera: native zero limits can mean unlimited capture.
  if (maxDuration < 1) return;
  return { maxDuration, maxFileSize };
}

export function recordingWarning(limitSeconds: number, elapsedSeconds: number): string | undefined {
  const remaining = Math.max(0, limitSeconds - elapsedSeconds);
  if (elapsedSeconds <= 0 || remaining <= 0 || remaining > (limitSeconds <= 5 * 60 ? 60 : 5 * 60)) return;
  const minutes = Math.ceil(remaining / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
}
