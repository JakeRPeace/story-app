export type ManifestLoad = 'ok' | 'missing' | 'quarantined';

export function canCleanUp(input: { manifest: ManifestLoad; clipPaths: string[]; corruptBackupExists: boolean }): boolean {
  return !input.corruptBackupExists && (input.manifest === 'ok' || input.clipPaths.length === 0);
}

export function orphanClips(clipPaths: string[], referenced: Set<string>, allowed: boolean): string[] {
  return allowed ? clipPaths.filter((path) => !referenced.has(path)) : [];
}
