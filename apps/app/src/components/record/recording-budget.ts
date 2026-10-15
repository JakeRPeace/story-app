/** 10 Mbps video + 128 kbps audio with 10% headroom, rounded up per minute. */
export const RECORDING_BYTES_PER_MINUTE = Math.ceil((10_000_000 + 128_000) / 8 * 60 * 1.1);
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

export function recordingWarning(limitSeconds: number, elapsedSeconds: number): string | undefined {
  const remaining = Math.max(0, limitSeconds - elapsedSeconds);
  if (elapsedSeconds <= 0 || remaining <= 0 || remaining > (limitSeconds <= 5 * 60 ? 60 : 5 * 60)) return;
  const minutes = Math.ceil(remaining / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
}
