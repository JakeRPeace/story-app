import { capTombstones, checkProtection, fileReferences, pruneTombstones, rebuildTombstones, removeStoryNotesFromBackup, type PendingTake, type ProtectionList } from './local-manifest-core';

const key = 'familystory.localStories.v1';
const checkKey = `${key}.protection-needs-check`;
const isNoteErasureFile = (name: string) => /\.note-erasure(?:\.json)?$/.test(name);
let lastSeen: string | null | undefined;

const quarantinedKeys = (name: ProtectionList) => typeof window === 'undefined' ? [] :
  Object.keys(window.localStorage).filter((storedKey) => storedKey.startsWith(`${key}.${name}.bad-`));

function readList(name: string): string[] | null {
  try {
    const values: unknown = typeof window === 'undefined' ? null : JSON.parse(window.localStorage.getItem(`${key}.${name}`) ?? 'null');
    return Array.isArray(values) && values.every((value) => typeof value === 'string') ? values : null;
  } catch { return null; }
}

const protectionExpected = () => typeof window !== 'undefined' && ['protected-clips', 'protected-clips-expected']
  .some((name) => window.localStorage.getItem(`${key}.${name}`) !== null);

function pendingProtectionLists(): ProtectionList[] {
  if (typeof window === 'undefined' || window.localStorage.getItem(checkKey) === null) return [];
  const names = readList('protection-needs-check');
  if (names?.length && names.every((name) => name === 'protected-clips' || name === 'tombstones')) return names as ProtectionList[];
  return ['protected-clips', 'tombstones'];
}

export const localStore = {
  get mergeBeforeWrite() {
    return typeof window !== 'undefined' && window.localStorage.getItem(key) !== lastSeen;
  },
  subscribe(listener: () => void) {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (event) => {
      if (event.key === key || event.key?.startsWith(`${key}.`) || event.key === null) listener();
    });
  },
  cacheFileName(_uri: string): string | undefined { return undefined; },
  pendingTakeRecoveries(_bookshelfId: string): PendingTake[] { return []; },
  async recoverCameraTake(_take: PendingTake): Promise<string> { throw new Error('Clips are not stored on web'); },
  pendingTakeNeedsCheck(): boolean { return false; },
  async checkCameraCache(): Promise<void> {},
  async clearPendingTakeCheck(_recoveredFileNames?: string[]): Promise<void> {},
  pendingWriteFailed(): boolean { return false; },
  markPendingWriteFailed(_take?: PendingTake): void {},
  clearPendingWriteFailed(): void {},
  pendingTakeUri(_take: PendingTake): string { return ''; },
  readPendingTake(): PendingTake | null { return null; },
  async quarantinePendingTake(): Promise<void> {},
  pendingTakeFilesExist(_take: PendingTake): boolean { return false; },
  async writePendingTake(_take: PendingTake): Promise<void> {},
  clearPendingTake(): void {},
  deletePendingTakeFiles(_take: PendingTake): void {},
  sweepCameraCache(): number | undefined { return undefined; },
  async readManifest(): Promise<string | null> {
    lastSeen = typeof window === 'undefined' ? null : window.localStorage.getItem(key);
    return lastSeen;
  },
  async quarantineManifest(json: string): Promise<void> {
    if (typeof window === 'undefined') return;
    const backup = `${key}.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(backup, json);
    if (window.localStorage.getItem(backup) !== json) throw new Error('Backup verification failed');
    window.localStorage.removeItem(key);
    lastSeen = null;
  },
  unresolvedBackupNames(includeResolved = false): string[] {
    if (typeof window === 'undefined') return [];
    let resolved: string[] = [];
    try { resolved = JSON.parse(window.localStorage.getItem(`${key}.backups-resolved`) ?? '[]'); } catch { /* Keep recovery enabled. */ }
    return Object.keys(window.localStorage).filter((name) => name.startsWith(`${key}.corrupt-`) && !isNoteErasureFile(name) && (includeResolved || !resolved.includes(name))).sort().reverse();
  },
  async listCorruptBackups(includeResolved = false): Promise<{ name: string; json: string }[]> {
    return this.unresolvedBackupNames(includeResolved).map((name) => {
      try { return { name, json: window.localStorage.getItem(name) ?? '' }; }
      catch { return { name, json: '' }; }
    });
  },
  async clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void> {
    if (typeof window === 'undefined') return;
    const unresolved = this.unresolvedBackupNames();
    const resolved = this.unresolvedBackupNames(true).filter((name) => !unresolved.includes(name));
    window.localStorage.setItem(`${key}.backups-resolved`, JSON.stringify([...new Set([...resolved, ...names])]));
    if (enableSweep && !this.needsCheck() && !this.corruptBackupExists()) window.localStorage.removeItem(`${key}.sweep-disabled`);
  },
  needsCheck(): boolean {
    return typeof window !== 'undefined' && window.localStorage.getItem(checkKey) !== null;
  },
  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    window.localStorage.setItem(checkKey, json);
    if (window.localStorage.getItem(checkKey) !== json) throw new Error('Protection check verification failed');
    for (const name of names) {
      const original = `${key}.${name}`;
      const contents = window.localStorage.getItem(original);
      if (contents === null) continue;
      let timestamp = Date.now();
      while (window.localStorage.getItem(`${original}.bad-${timestamp}`) !== null) timestamp++;
      const backup = `${original}.bad-${timestamp}`;
      window.localStorage.setItem(backup, contents);
      if (window.localStorage.getItem(backup) !== contents) throw new Error('Protection quarantine failed');
      window.localStorage.removeItem(original);
    }
  },
  async repairProtection(current: unknown[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const referenced = fileReferences(current);
    const pending = pendingProtectionLists();
    // Keep the readable skip list until both replacement lists are verified.
    await this.quarantineProtection([...new Set<ProtectionList>([...pending, 'tombstones'])]);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    const quarantined = quarantinedKeys('tombstones').map((name) => ({ json: window.localStorage.getItem(name) ?? '' }));
    await this.writeTombstones(rebuildTombstones(current, this.tombstones(), quarantined, await this.listCorruptBackups(true)), false, current);
    this.tombstones();
    for (const name of ['tombstones', 'protected-clips'] as const) for (const storedKey of quarantinedKeys(name)) window.localStorage.removeItem(storedKey);
    window.localStorage.removeItem(checkKey);
  },
  protectedClipPaths(): string[] {
    const paths = readList('protected-clips');
    if (paths === null && protectionExpected()) throw new Error('Clip protection unreadable');
    return paths ?? [];
  },
  protectionMissing(): boolean {
    if (typeof window === 'undefined' || readList('protected-clips') !== null) return false;
    const missing = protectionExpected() || this.corruptBackupExists(true);
    if (__DEV__ && missing) console.info('[local-stories] protection missing');
    return missing;
  },
  async writeProtectedClips(paths: string[]): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(`${key}.protected-clips-expected`, '1');
    const json = JSON.stringify([...new Set(paths.filter((path) => this.resolveClipUri(path)))]);
    window.localStorage.setItem(`${key}.protected-clips`, json);
    if (window.localStorage.getItem(`${key}.protected-clips`) !== json) throw new Error('Clip protection verification failed');
  },
  tombstones(): string[] {
    const values: unknown = typeof window === 'undefined' ? [] : JSON.parse(window.localStorage.getItem(`${key}.tombstones`) ?? '[]');
    if (!Array.isArray(values) || values.some((value) => typeof value !== 'string')) throw new Error('Invalid tombstones');
    return values;
  },

  async writeTombstones(values: string[], prune = false, current: unknown[] = []): Promise<void> {
    if (typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(key);
    const manifest = stored === null ? null : JSON.parse(stored);
    if (manifest !== null && !Array.isArray(manifest?.stories)) throw new Error('Manifest unreadable');
    const records = [...current, ...(manifest?.stories ?? [])];
    const pending = this.readPendingTake();
    const paths = this.listClipPaths();
    const entries = prune ? pruneTombstones(values, paths, await this.listCorruptBackups(true), records, pending) : values;
    const json = JSON.stringify(capTombstones(entries, paths, records, pending));
    window.localStorage.setItem(`${key}.tombstones`, json);
    if (window.localStorage.getItem(`${key}.tombstones`) !== json) throw new Error('Tombstone verification failed');
  },
  async appendTombstones(values: string[]): Promise<boolean> {
    const protection = await checkProtection(this);
    if (protection.needsCheck) return false;
    if (typeof window !== 'undefined' && values.length) {
      await this.writeTombstones([...protection.tombstones, ...values], true);
    }
    return true;
  },
  olderRecordingsBytes(_referenced: Set<string>): number { return 0; },
  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackupNames(includeResolved).length > 0;
  },
  sweepDisabled(): boolean {
    return this.needsCheck() || this.protectionMissing() || (typeof window !== 'undefined' && window.localStorage.getItem(`${key}.sweep-disabled`) !== null);
  },
  async disableSweep(fingerprint: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(`${key}.sweep-disabled`, fingerprint);
  },
  async recoveryIncident(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    return this.unresolvedBackupNames()[0] ?? window.localStorage.getItem(`${key}.sweep-disabled`) ?? (this.protectionMissing() ? 'protection missing' : null);
  },
  async noticeDismissed(): Promise<string | null> {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(`${key}.notice-dismissed`);
  },
  async dismissRecoveryNotice(incident: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(`${key}.notice-dismissed`, incident);
  },
  async manifestReferences(path: string): Promise<boolean> {
    const json = typeof window === 'undefined' ? null : window.localStorage.getItem(key);
    const manifest = json === null ? null : JSON.parse(json);
    return Array.isArray(manifest?.stories) && manifest.stories.some((record: { media?: { relativePath?: string } } | null) => record?.media?.relativePath === path);
  },
  async writeManifest(json: string): Promise<void> {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, json);
      lastSeen = json;
    }
  },
  cleanupNoteErasureFiles(): void {
    if (typeof window === 'undefined') return;
    for (const name of Object.keys(window.localStorage)) {
      if (name.startsWith(`${key}.corrupt-`) && isNoteErasureFile(name)) {
        try { window.localStorage.removeItem(name); } catch { /* Retry cleanup on the next load. */ }
      }
    }
  },
  async removeStoryNotes(ids: string[]): Promise<string[]> {
    if (typeof window === 'undefined') return ids;
    const pending = new Set<string>();
    for (const name of this.unresolvedBackupNames(true)) {
      let affected = ids;
      try {
        const json = window.localStorage.getItem(name);
        if (json === null) continue;
        const result = removeStoryNotesFromBackup(json, ids);
        for (const id of result.pendingIds) pending.add(id);
        if (result.json === json) continue;
        affected = result.scrubbedIds;
        const temporary = `${name}.note-erasure.json`;
        window.localStorage.setItem(temporary, result.json);
        if (window.localStorage.getItem(temporary) !== result.json) throw new Error('Story note erasure failed');
        window.localStorage.setItem(name, result.json);
        if (window.localStorage.getItem(name) !== result.json) throw new Error('Story note erasure failed');
        window.localStorage.removeItem(temporary);
      } catch {
        for (const id of affected) pending.add(id);
      }
    }
    return [...pending];
  },
  async moveClipIn(_sourceUri: string, _storyId: string): Promise<string> {
    throw new Error('Clips are not stored on web');
  },
  sourceExists(_sourceUri: string): boolean { return false; },
  deleteSource(_sourceUri: string): void {},
  listClipPaths(): string[] { return []; },
  resolveClipUri(_relativePath: string): string | undefined { return undefined; },
  deleteClip(_relativePath: string): void {},
};
