/** 10 Mbps is about 75 MB/minute; leave 200 MB for the phone. */
export function recordingMinutes(freeBytes: number | undefined, factor: 1 | 2): number {
  // An unavailable storage reading should not prevent recording.
  if (freeBytes === undefined || !Number.isFinite(freeBytes)) return 30;
  return Math.max(0, Math.min(30, Math.floor((freeBytes - 200_000_000) / (75_000_000 * factor))));
}

/** 10 Mbps video + 128 kbps audio, with 10% headroom. */
export function maxRecordingFileSize(seconds: number): number {
  return Math.ceil((10_000_000 + 128_000) / 8 * seconds * 1.1);
}

export function recordingWarning(limitSeconds: number, elapsedSeconds: number): string | undefined {
  const remaining = Math.max(0, limitSeconds - elapsedSeconds);
  if (elapsedSeconds <= 0 || remaining <= 0 || remaining > (limitSeconds <= 5 * 60 ? 60 : 5 * 60)) return;
  const minutes = Math.ceil(remaining / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
}
