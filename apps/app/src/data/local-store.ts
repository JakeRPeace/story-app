/**
 * Media stays in durable Paths.document/stories, not cache. In Expo Go on iOS,
 * stories/ is included in iCloud device backup: SDK 57 exposes neither Application
 * Support nor NSURLIsExcludedFromBackupKey, and Expo Go cannot add native modules.
 * TODO(A-06): a dev build should add a small native module or config plugin to set
 * NSURLIsExcludedFromBackupKey on stories/.
 */
import { File, Directory, Paths } from 'expo-file-system';

const directory = () => new Directory(Paths.document, 'stories');
const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4(?:\.tmp)?$/.test(path) ? new File(Paths.document, path) : undefined;
const cacheFilename = (uri: string) => {
  const prefix = `${Paths.cache.uri.replace(/\/$/, '')}/`;
  const normalized = new File(uri).uri;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : undefined;
};
// Retry protection and imports live only in memory, indexed by relative cache filename.
let pendingRetrySource: string | undefined;
const pendingImports = new Map<string, string>();
let cameraCacheSwept = false;

export const localStore = {
  mergeBeforeWrite: false,
  subscribe(_listener: () => void) {},
  rememberPendingRecording(uri?: string) {
    pendingRetrySource = uri ? cacheFilename(uri) : undefined;
  },
  sweepCameraCache(): number | undefined {
    if (cameraCacheSwept) return;
    cameraCacheSwept = true;
    let count = 0;
    const visit = (dir: Directory) => {
      if (!dir.exists) return;
      for (const entry of dir.list()) {
        try {
          if (entry instanceof Directory) visit(entry);
          else if (/\.(mp4|mov)$/i.test(entry.name) && cacheFilename(entry.uri) !== pendingRetrySource) {
            entry.delete();
            count++;
          }
        } catch { /* Try the remaining cache entries. */ }
      }
    };
    // SDK 57 expo-camera writes .mp4 (Android) / .mov (iOS) under cache/Camera.
    try { visit(new Directory(Paths.cache, 'Camera')); } catch { /* Cache may be inaccessible. */ }
    return count;
  },

  async readManifest(): Promise<string | null> {
    const file = new File(directory(), 'manifest.json');
    const temporary = new File(directory(), 'manifest.json.tmp');
    const selected = file.exists ? file : temporary;
    if (!selected.exists) return null;
    const json = await selected.text();
    if (!file.exists) {
      try { JSON.parse(json); } catch { return json; }
      await temporary.move(file);
    }
    return json;
  },

  async quarantineManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const original = new File(dir, 'manifest.json');
    const selected = original.exists ? original : new File(dir, 'manifest.json.tmp');
    const size = selected.size;
    const backup = new File(dir, `manifest.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    backup.write(json);
    if (!backup.exists || backup.size !== size) throw new Error('Backup verification failed');
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(dir, name);
      if (file.exists) file.delete();
    }
  },

  unresolvedBackups(includeResolved = false): File[] {
    const dir = directory();
    const marker = new File(dir, 'backups-resolved.json');
    let resolved: string[] = [];
    try { if (marker.exists) resolved = JSON.parse(marker.textSync()); } catch { /* Keep recovery enabled. */ }
    return dir.exists ? dir.list().filter((entry): entry is File =>
      entry instanceof File && /^manifest\.corrupt-.*\.json$/.test(entry.name) && (includeResolved || !resolved.includes(entry.name)))
      .sort((a, b) => b.name.localeCompare(a.name)) : [];
  },

  async listCorruptBackups(includeResolved = false): Promise<{ name: string; json: string }[]> {
    return Promise.all(this.unresolvedBackups(includeResolved).map(async (file) => {
      try { return { name: file.name, json: await file.text() }; }
      catch { return { name: file.name, json: '' }; }
    }));
  },

  async clearRecoveryFlags(names: string[], enableSweep: boolean, _deleteNames: string[] = []): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    const unresolved = new Set(this.unresolvedBackups().map((file) => file.name));
    const resolved = this.unresolvedBackups(true).filter((file) => !unresolved.has(file.name)).map((file) => file.name);
    new File(directory(), 'backups-resolved.json').write(JSON.stringify([...new Set([...resolved, ...names])]));
    const marker = new File(directory(), 'sweep-disabled.json');
    if (enableSweep && !this.corruptBackupExists() && marker.exists) marker.delete();
  },

  protectedClipPaths(): string[] {
    const paths = new Set<string>();
    // An interrupted iOS overwrite can leave only the temporary file.
    for (const name of ['protected-clips.json', 'protected-clips.json.tmp']) {
      const file = new File(directory(), name);
      if (!file.exists) continue;
      const stored: unknown = JSON.parse(file.textSync());
      if (!Array.isArray(stored) || stored.some((path) => typeof path !== 'string')) throw new Error('Invalid clip protection');
      for (const path of stored) paths.add(path);
    }
    return [...paths];
  },

  async writeProtectedClips(paths: string[]): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const json = JSON.stringify(paths);
    const temporary = new File(dir, 'protected-clips.json.tmp');
    temporary.write(json);
    if (temporary.textSync() !== json) throw new Error('Clip protection verification failed');
    const file = new File(dir, 'protected-clips.json');
    await temporary.move(file, { overwrite: true });
    // Verify the promoted file itself before discarding the recovery copy.
    if (!file.exists || file.textSync() !== json) throw new Error('Clip protection verification failed');
    const leftover = new File(dir, 'protected-clips.json.tmp');
    if (leftover.exists) leftover.delete();
  },

  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackups(includeResolved).length > 0;
  },

  sweepDisabled(): boolean {
    return new File(directory(), 'sweep-disabled.json').exists;
  },

  async disableSweep(fingerprint: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'sweep-disabled.json').write(fingerprint);
  },

  async recoveryIncident(): Promise<string | null> {
    const dir = directory();
    const backup = this.unresolvedBackups()[0];
    if (backup) return backup.name;
    const marker = new File(dir, 'sweep-disabled.json');
    return marker.exists ? marker.text() : null;
  },

  async noticeDismissed(): Promise<string | null> {
    const marker = new File(directory(), 'notice-dismissed.json');
    return marker.exists ? marker.text() : null;
  },

  async dismissRecoveryNotice(incident: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'notice-dismissed.json').write(incident);
  },

  async manifestReferences(path: string): Promise<boolean> {
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(directory(), name);
      if (file.exists) {
        const manifest = JSON.parse(await file.text());
        if (Array.isArray(manifest?.stories) && manifest.stories.some((record: { media?: { relativePath?: string } } | null) => record?.media?.relativePath === path)) return true;
      }
    }
    return false;
  },

  async writeManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const temporary = new File(dir, 'manifest.json.tmp');
    temporary.write(json);
    // Leave the temporary manifest available for recovery if promotion fails.
    await temporary.move(new File(dir, 'manifest.json'), { overwrite: true });
    const leftover = new File(dir, 'manifest.json.tmp');
    if (leftover.exists) leftover.delete();
  },

  async moveClipIn(sourceUri: string, storyId: string): Promise<string> {
    const key = cacheFilename(sourceUri);
    if (!key) throw new Error('Invalid camera source');
    await this.restoreSource(sourceUri);
    const takeId = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const relativePath = pendingImports.get(key) ?? `stories/${storyId}-${takeId}.mp4`;
    if (!relativePath.startsWith(`stories/${storyId}-`)) throw new Error('Pending take belongs to another draft');
    const destination = clip(relativePath);
    const temporary = clip(`${relativePath}.tmp`);
    if (!destination || !temporary) throw new Error('Invalid Story id');
    directory().create({ intermediates: true, idempotent: true });
    if (destination.exists && destination.size > 0) return relativePath;
    pendingImports.set(key, relativePath);
    try {
      // SDK 57 File.move supports same-volume cache -> document renames: budget 1x.
      const source = new File(sourceUri);
      const size = temporary.exists ? temporary.size : source.size;
      if (!temporary.exists) await source.move(temporary);
      if (!temporary.exists || size <= 0 || temporary.size !== size) throw new Error('Clip verification failed');
      await temporary.move(destination);
      if (!destination.exists || destination.size !== size) throw new Error('Clip verification failed');
      return relativePath;
    } catch (error) {
      await this.restoreSource(sourceUri).catch(() => {});
      throw error;
    }
  },

  async restoreSource(sourceUri: string): Promise<void> {
    const key = cacheFilename(sourceUri);
    const path = key && pendingImports.get(key);
    if (!path || await this.manifestReferences(path)) return;
    const source = new File(sourceUri);
    const moved = [clip(path), clip(`${path}.tmp`)].find((file) => file?.exists);
    if (moved && !source.exists) await moved.move(source);
    if (source.exists) pendingImports.delete(key!);
  },

  sourceExists(sourceUri: string): boolean { return new File(sourceUri).exists; },

  deleteSource(sourceUri: string): void {
    const source = new File(sourceUri);
    if (source.exists) source.delete();
    const key = cacheFilename(sourceUri);
    if (key) pendingImports.delete(key);
    pendingRetrySource = undefined;
  },

  listClipPaths(): string[] {
    const dir = directory();
    return dir.exists ? dir.list().filter((entry) => entry instanceof File && /\.mp4(?:\.tmp)?$/.test(entry.name))
      .map((entry) => `stories/${entry.name}`) : [];
  },

  resolveClipUri(relativePath: string): string | undefined {
    const file = clip(relativePath);
    return file?.exists && file.size > 0 ? file.uri : undefined;
  },

  clipModificationTime(relativePath: string): number | null | undefined {
    return clip(relativePath)?.modificationTime;
  },

  deleteClip(relativePath: string): void {
    if (this.protectedClipPaths().includes(relativePath)) return;
    const file = clip(relativePath);
    if (file?.exists) file.delete();
  },
};
