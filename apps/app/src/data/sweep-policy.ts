export type ManifestLoad = 'ok' | 'missing' | 'quarantined';

export function canCleanUp(input: { manifest: ManifestLoad; clipPaths: string[]; corruptBackupExists: boolean; sweepDisabled: boolean }): boolean {
  return !input.sweepDisabled && !input.corruptBackupExists && (input.manifest === 'ok' || input.clipPaths.length === 0);
}

export function orphanClips(clipPaths: string[], referenced: Set<string>, allowed: boolean, protectedPaths = new Set<string>()): string[] {
  return allowed ? clipPaths.filter((path) => !referenced.has(path) && !protectedPaths.has(path)) : [];
}
