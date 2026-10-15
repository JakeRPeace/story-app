/**
 * Media stays in durable Paths.document/stories, not cache. In Expo Go on iOS,
 * stories/ is included in iCloud device backup: SDK 57 exposes neither Application
 * Support nor NSURLIsExcludedFromBackupKey, and Expo Go cannot add native modules.
 * TODO(A-06): a dev build should add a small native module or config plugin to set
 * NSURLIsExcludedFromBackupKey on stories/.
 */
import { File, Directory, Paths } from 'expo-file-system';
import { checkProtection, pruneTombstones, validPendingTake, type PendingTake, type ProtectionList } from './local-manifest-core';

const directory = () => new Directory(Paths.document, 'stories');
const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4(?:\.tmp)?$/.test(path) ? new File(Paths.document, path) : undefined;
const cacheFilename = (uri: string) => {
  const prefix = `${Paths.cache.uri.replace(/\/$/, '')}/Camera/`;
  const normalized = new File(uri).uri;
  const name = normalized.startsWith(prefix) ? normalized.slice(prefix.length) : '';
  return /^[a-z0-9_-]+\.(mp4|mov)$/i.test(name) ? name : undefined;
};
let cameraCacheSwept = false;

const protectionExpected = () => ['protected-clips.json', 'protected-clips.json.tmp', 'protected-clips-expected.json']
  .some((name) => new File(directory(), name).exists);
const checkMarker = () => new File(directory(), 'protection-needs-check.json');

function pendingProtectionLists(): ProtectionList[] {
  const marker = checkMarker();
  if (!marker.exists) return [];
  try {
    const names: unknown = JSON.parse(marker.textSync());
    if (Array.isArray(names) && names.length && names.every((name) => name === 'protected-clips' || name === 'tombstones')) return names;
  } catch { /* An unreadable marker requires both lists to be repaired. */ }
  return ['protected-clips', 'tombstones'];
}

function readList(name: string): string[] | null {
  const main = new File(directory(), `${name}.json`), temporary = new File(directory(), `${name}.json.tmp`);
  for (const file of [main, temporary]) {
    let stored: unknown;
    try { stored = JSON.parse(file.textSync()); } catch { continue; }
    if (!Array.isArray(stored) || stored.some((value) => typeof value !== 'string')) continue;
    if (file === main && temporary.exists) temporary.delete();
    return stored;
  }
  return null;
}

async function writeList(name: string, values: string[]) {
  const dir = directory();
  dir.create({ intermediates: true, idempotent: true });
  const json = JSON.stringify([...new Set(values)]);
  const temporary = new File(dir, `${name}.json.tmp`), file = new File(dir, `${name}.json`);
  const message = name === 'protected-clips' ? 'Clip protection verification failed' : 'Tombstone verification failed';
  temporary.write(json);
  if (temporary.textSync() !== json) throw new Error(message);
  await temporary.move(file, { overwrite: true });
  if (!file.exists || file.textSync() !== json) throw new Error(message);
  const leftover = new File(dir, `${name}.json.tmp`);
  if (leftover.exists) leftover.delete();
}

export const localStore = {
  mergeBeforeWrite: false,
  subscribe(_listener: () => void) {},
  cacheFileName: cacheFilename,
  pendingTakeUri(take: PendingTake): string { return new File(Paths.cache, 'Camera', take.cacheFileName).uri; },
  readPendingTake(): PendingTake | null {
    const main = new File(directory(), 'pending-take.json'), temporary = new File(directory(), 'pending-take.json.tmp');
    for (const file of [main, temporary]) {
      try {
        const take: unknown = JSON.parse(file.textSync());
        if (!validPendingTake(take)) continue;
        if (file === main && temporary.exists) temporary.delete();
        return take;
      } catch { /* Try the other atomic-write candidate. */ }
    }
    if (main.exists || temporary.exists) throw new Error('Pending take unreadable');
    return null;
  },
  async quarantinePendingTake(): Promise<void> {
    // The unreadable marker may be the only reference to an unfinished recording.
    cameraCacheSwept = true;
    const dir = directory();
    for (const name of ['pending-take.json', 'pending-take.json.tmp']) {
      const file = new File(dir, name);
      if (!file.exists) continue;
      let timestamp = Date.now();
      while (new File(dir, `${name}.bad-${timestamp}`).exists) timestamp++;
      await file.move(new File(dir, `${name}.bad-${timestamp}`));
    }
  },
  pendingTakeFilesExist(take: PendingTake): boolean {
    return this.sourceExists(this.pendingTakeUri(take)) || !!(take.importPath &&
      [take.importPath, `${take.importPath}.tmp`].some((path) => clip(path)?.exists));
  },
  async writePendingTake(take: PendingTake): Promise<void> {
    if (!validPendingTake(take)) throw new Error('Invalid pending take');
    directory().create({ intermediates: true, idempotent: true });
    const json = JSON.stringify(take);
    const temporary = new File(directory(), 'pending-take.json.tmp'), file = new File(directory(), 'pending-take.json');
    temporary.write(json);
    if (temporary.textSync() !== json) throw new Error('Pending take verification failed');
    await temporary.move(file, { overwrite: true });
    if (!file.exists || file.textSync() !== json) throw new Error('Pending take verification failed');
    const leftover = new File(directory(), 'pending-take.json.tmp');
    if (leftover.exists) leftover.delete();
  },
  clearPendingTake(): void {
    for (const name of ['pending-take.json.tmp', 'pending-take.json']) {
      const file = new File(directory(), name);
      if (file.exists) file.delete();
    }
  },
  deletePendingTakeFiles(take: PendingTake): void {
    if (this.needsCheck()) return;
    this.deleteSource(this.pendingTakeUri(take));
    if (take.importPath) for (const path of [take.importPath, `${take.importPath}.tmp`]) {
      const file = clip(path);
      if (file?.exists) file.delete();
    }
  },
  sweepCameraCache(): number | undefined {
    if (cameraCacheSwept || this.needsCheck()) return;
    const pending = this.readPendingTake(); // Fail closed if the marker cannot be read.
    cameraCacheSwept = true;
    const cutoff = Date.now() - 10 * 60 * 1000;
    let count = 0;
    const visit = (dir: Directory) => {
      if (!dir.exists) return;
      for (const entry of dir.list()) {
        try {
          if (entry instanceof Directory) visit(entry);
          else if (/\.(mp4|mov)$/i.test(entry.name) && cacheFilename(entry.uri) !== pending?.cacheFileName) {
            const modifiedAt = entry.lastModified ?? entry.modificationTime;
            if (modifiedAt == null || !Number.isFinite(modifiedAt) || modifiedAt >= cutoff) continue;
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

  async clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    const unresolved = new Set(this.unresolvedBackups().map((file) => file.name));
    const resolved = this.unresolvedBackups(true).filter((file) => !unresolved.has(file.name)).map((file) => file.name);
    new File(directory(), 'backups-resolved.json').write(JSON.stringify([...new Set([...resolved, ...names])]));
    const marker = new File(directory(), 'sweep-disabled.json');
    if (enableSweep && !this.needsCheck() && !this.corruptBackupExists() && marker.exists) marker.delete();
  },

  needsCheck(): boolean {
    return checkMarker().exists;
  },

  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    // Persist the block before moving anything, so a relaunch cannot enable deletion.
    const marker = checkMarker();
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    marker.write(json);
    if (marker.textSync() !== json) throw new Error('Protection check verification failed');
    for (const name of names) for (const suffix of ['.json', '.json.tmp']) {
      const file = new File(dir, `${name}${suffix}`);
      if (!file.exists) continue;
      let timestamp = Date.now();
      while (new File(dir, `${file.name}.bad-${timestamp}`).exists) timestamp++;
      const backup = new File(dir, `${file.name}.bad-${timestamp}`);
      const original = new File(file.uri);
      await file.move(backup);
      if (!backup.exists || original.exists) throw new Error('Protection quarantine failed');
    }
  },

  async repairProtection(referenced: Set<string>): Promise<void> {
    const pending = pendingProtectionLists();
    // Retry an interrupted quarantine before replacing any remaining bad file.
    if (pending.length) await this.quarantineProtection(pending);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    if (pending.includes('tombstones')) await writeList('tombstones', []);
    this.tombstones();
    const protectedPaths = new Set(this.protectedClipPaths());
    if (this.listClipPaths().some((path) => !referenced.has(path) && !protectedPaths.has(path))) throw new Error('Clip protection verification failed');
    const marker = checkMarker();
    if (marker.exists) marker.delete();
  },

  protectedClipPaths(): string[] {
    const paths = readList('protected-clips');
    if (paths === null && protectionExpected()) throw new Error('Clip protection unreadable');
    return paths ?? [];
  },

  protectionMissing(): boolean {
    const missing = readList('protected-clips') === null &&
      (protectionExpected() || this.corruptBackupExists(true));
    if (__DEV__ && missing) console.info('[local-stories] protection missing');
    return missing;
  },

  async writeProtectedClips(paths: string[]): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'protected-clips-expected.json').write('1');
    await writeList('protected-clips', paths.filter((path) => clip(path)?.exists));
  },

  tombstones(): string[] {
    const values = readList('tombstones');
    if (!values && ['tombstones.json', 'tombstones.json.tmp'].some((name) => new File(directory(), name).exists)) throw new Error('Invalid tombstones');
    return values ?? [];
  },

  async appendTombstones(values: string[]): Promise<boolean> {
    const protection = await checkProtection(this);
    if (protection.needsCheck) return false;
    if (values.length) {
      const entries = new Set([...protection.tombstones, ...values]);
      await writeList('tombstones', pruneTombstones([...entries], this.listClipPaths(), await this.listCorruptBackups(true)));
    }
    return true;
  },

  olderRecordingsBytes(referenced: Set<string>): number {
    const paths = new Set([...this.protectedClipPaths(), ...this.listClipPaths().filter((path) => !referenced.has(path))]);
    return [...paths].reduce((total, path) => total + (clip(path)?.size ?? 0), 0);
  },

  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackups(includeResolved).length > 0;
  },

  sweepDisabled(): boolean {
    return this.needsCheck() || this.protectionMissing() || new File(directory(), 'sweep-disabled.json').exists;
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
    return marker.exists ? marker.text() : this.protectionMissing() ? 'protection missing' : null;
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
    const pending = this.readPendingTake();
    if (!key || !pending || pending.draftId !== storyId || pending.cacheFileName !== key) throw new Error('Pending take unavailable');
    const takeId = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const relativePath = pending.importPath ?? `stories/${storyId}-${takeId}.mp4`;
    if (!relativePath.startsWith(`stories/${storyId}-`)) throw new Error('Pending take belongs to another draft');
    const destination = clip(relativePath);
    const temporary = clip(`${relativePath}.tmp`);
    if (!destination || !temporary) throw new Error('Invalid Story id');
    directory().create({ intermediates: true, idempotent: true });
    if (destination.exists && destination.size > 0) return relativePath;
    await this.writePendingTake({ ...pending, importPath: relativePath });
    // SDK 57 File.move supports same-volume cache -> document renames: budget 1x.
    const source = new File(sourceUri);
    const size = temporary.exists ? temporary.size : source.size;
    if (!temporary.exists) await source.move(temporary);
    if (!temporary.exists || size <= 0 || temporary.size !== size) throw new Error('Clip verification failed');
    await temporary.move(destination);
    if (!destination.exists || destination.size !== size) throw new Error('Clip verification failed');
    return relativePath;
  },

  sourceExists(sourceUri: string): boolean { return new File(sourceUri).exists; },

  deleteSource(sourceUri: string): void {
    if (this.needsCheck()) return;
    const source = new File(sourceUri);
    if (source.exists) source.delete();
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
    if (this.needsCheck()) return;
    try {
      this.tombstones();
      if (this.protectedClipPaths().includes(relativePath)) return;
    } catch { return; }
    const file = clip(relativePath);
    if (file?.exists) file.delete();
  },
};
