import { backupCovers, capTombstones, checkProtection, fileReferences, pruneTombstones, rebuildTombstones, removeStoryNotesFromBackup, validateBackupJson, validateManifestJson, validateStringListJson, type PendingTake, type ProtectionList } from './local-manifest-core';

const key = 'familystory.localStories.v1';
const checkKey = `${key}.protection-needs-check`;
const isNoteErasureFile = (name: string) => /\.note-erasure(?:\.json)?(?:\.bad-.*)?$/.test(name);
let lastSeen: string | null | undefined;
let manifestNeedsCheck = false;
let erasureNeedsCheck = false;
const unreadableLists = new Set<string>();
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const raw = (_json: string) => {};

function verify(name: string, json: string, validate: (json: string) => void, message: string) {
  const stored = window.localStorage.getItem(name);
  if (stored !== json) throw new Error(message);
  validate(stored);
}

function quarantine(name: string, backup: string): void {
  const contents = window.localStorage.getItem(name);
  if (contents === null) return;
  // Quarantines may intentionally contain unparseable JSON. Verify exact bytes.
  window.localStorage.setItem(backup, contents);
  let validate = raw;
  try { JSON.parse(contents); validate = JSON.parse; } catch { /* Preserve corrupt bytes exactly. */ }
  verify(backup, contents, validate, 'Quarantine verification failed');
  window.localStorage.removeItem(name);
}

function writeVerified(name: string, json: string, validate: (json: string) => void, message: string, temporary = `${name}.tmp`) {
  validate(json);
  const previous = window.localStorage.getItem(name);
  if (window.localStorage.getItem(temporary) !== null) {
    let readable = false, covered = false;
    try {
      const staged = window.localStorage.getItem(temporary)!;
      validateBackupJson(staged);
      readable = true;
      if ((name === key || name.startsWith(`${key}.corrupt-`)) && previous !== null) {
        verify(name, previous, validateBackupJson, message);
        covered = backupCovers(previous, staged);
      }
    } catch { /* Preserve malformed bytes outside backup discovery. */ }
    const backup = (name === key || name.startsWith(`${key}.corrupt-`)) && readable ? `${key}.corrupt-${unique()}` : `${temporary}.bad-${unique()}`;
    if (covered) window.localStorage.removeItem(temporary);
    else quarantine(temporary, backup);
  }
  window.localStorage.setItem(temporary, json);
  verify(temporary, json, validate, message);
  // setItem replaces a single key atomically; the verified stage also survives
  // quota errors or an interrupted read-back of the committed value.
  try {
    window.localStorage.setItem(name, json);
    verify(name, json, validate, message);
  } catch (error) {
    // A rejected setItem leaves the previous value intact. Do not retain
    // newly entered private content after an ordinary failed save.
    try {
      if (name === key && previous !== null) {
        verify(name, previous, validate, message);
        window.localStorage.removeItem(temporary);
      }
    } catch { /* The stage is still needed for recovery. */ }
    throw error;
  }
  window.localStorage.removeItem(temporary);
}

const quarantinedKeys = (name: ProtectionList) => typeof window === 'undefined' ? [] :
  Object.keys(window.localStorage).filter((storedKey) => storedKey.startsWith(`${key}.${name}.bad-`) || storedKey.startsWith(`${key}.${name}.tmp.bad-`));

function readList(name: string): string[] | null {
  if (typeof window === 'undefined') return null;
  const values = new Set<string>();
  let readable = false;
  unreadableLists.delete(name);
  const quarantined = name === 'tombstones' || name === 'protected-clips' ? quarantinedKeys(name) : [];
  for (const storedKey of [`${key}.${name}`, `${key}.${name}.tmp`, ...quarantined]) try {
    const text = window.localStorage.getItem(storedKey);
    if (text === null) continue;
    const stored: unknown = JSON.parse(text);
    if (!Array.isArray(stored) || !stored.every((value) => typeof value === 'string')) { unreadableLists.add(name); continue; }
    readable = true;
    for (const value of stored) values.add(value);
  } catch { unreadableLists.add(name); }
  return readable ? [...values] : null;
}

const protectionExpected = () => typeof window !== 'undefined' && ['protected-clips', 'protected-clips.tmp', 'protected-clips-expected']
  .some((name) => window.localStorage.getItem(`${key}.${name}`) !== null);

function pendingProtectionLists(): ProtectionList[] {
  if (typeof window === 'undefined' || [checkKey, `${checkKey}.tmp`].every((name) => window.localStorage.getItem(name) === null)) return [];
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
    if (typeof window === 'undefined') return lastSeen = null;
    let invalid: string | undefined;
    let unreadable = false;
    for (const name of [key, `${key}.tmp`]) {
      let json: string | null;
      try { json = window.localStorage.getItem(name); } catch { unreadable = true; continue; }
      if (json === null) continue;
      try { validateManifestJson(json); } catch { invalid ??= json; continue; }
      if (name === key) {
        try {
          const staged = window.localStorage.getItem(`${key}.tmp`);
          if (staged !== null) {
            let valid = true;
            try { validateManifestJson(staged); } catch { valid = false; }
            if (valid && backupCovers(json, staged)) {
              verify(key, json, validateManifestJson, 'Manifest verification failed');
              window.localStorage.removeItem(`${key}.tmp`);
            } else quarantine(`${key}.tmp`, valid ? `${key}.corrupt-${unique()}` : `${key}.tmp.bad-${unique()}`);
          }
        } catch { manifestNeedsCheck = true; return lastSeen = json; }
      }
      if (name !== key) {
        quarantine(key, `${key}.corrupt-${unique()}`);
        verify(name, json, validateManifestJson, 'Manifest verification failed');
        window.localStorage.setItem(key, json);
        verify(key, json, validateManifestJson, 'Manifest verification failed');
        window.localStorage.removeItem(name);
      }
      manifestNeedsCheck = false;
      return lastSeen = json;
    }
    manifestNeedsCheck = unreadable;
    if (invalid !== undefined) return lastSeen = invalid;
    if (unreadable) throw new Error('Manifest unreadable');
    return lastSeen = null;
  },
  async quarantineManifest(json: string): Promise<void> {
    if (typeof window === 'undefined') return;
    manifestNeedsCheck = true;
    for (const name of [key, `${key}.tmp`]) quarantine(name, `${key}.corrupt-${unique()}`);
    lastSeen = null;
    void json;
  },
  unresolvedBackupNames(includeResolved = false): string[] {
    if (typeof window === 'undefined') return [];
    let resolved: string[] = [];
    resolved = readList('backups-resolved') ?? [];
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
    writeVerified(`${key}.backups-resolved`, JSON.stringify([...new Set([...resolved, ...names])]), validateStringListJson, 'Recovery verification failed');
    if (enableSweep && !this.needsCheck() && !this.corruptBackupExists()) for (const suffix of ['.tmp', '']) window.localStorage.removeItem(`${key}.sweep-disabled${suffix}`);
  },
  needsCheck(): boolean {
    return manifestNeedsCheck || (typeof window !== 'undefined' && ([checkKey, `${checkKey}.tmp`].some((name) => window.localStorage.getItem(name) !== null) ||
      unreadableLists.has('tombstones') || unreadableLists.has('protected-clips')));
  },
  unreadableProtectionLists(): ProtectionList[] {
    return [...unreadableLists].filter((name): name is ProtectionList => name === 'protected-clips' || name === 'tombstones');
  },
  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    writeVerified(checkKey, json, validateStringListJson, 'Protection check verification failed');
    for (const name of names) for (const suffix of ['', '.tmp']) {
      const original = `${key}.${name}${suffix}`;
      quarantine(original, `${key}.${name}.bad-${unique()}`);
    }
  },
  async repairProtection(current: unknown[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const referenced = fileReferences(current);
    const pending = [...pendingProtectionLists(), ...[...unreadableLists].filter((name): name is ProtectionList => name === 'tombstones' || name === 'protected-clips')];
    // Keep the readable skip list until both replacement lists are verified.
    await this.quarantineProtection([...new Set<ProtectionList>([...pending, 'tombstones'])]);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    const quarantined = quarantinedKeys('tombstones').map((name) => ({ json: window.localStorage.getItem(name) ?? '' }));
    await this.writeTombstones(rebuildTombstones(current, this.tombstones(), quarantined, await this.listCorruptBackups(true)), false, current);
    this.tombstones();
    for (const name of ['tombstones', 'protected-clips'] as const) for (const storedKey of quarantinedKeys(name)) window.localStorage.removeItem(storedKey);
    unreadableLists.delete('tombstones');
    unreadableLists.delete('protected-clips');
    window.localStorage.removeItem(checkKey);
    window.localStorage.removeItem(`${checkKey}.tmp`);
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
    writeVerified(`${key}.protected-clips-expected`, '1', raw, 'Protection marker verification failed');
    const json = JSON.stringify([...new Set(paths.filter((path) => this.resolveClipUri(path)))]);
    writeVerified(`${key}.protected-clips`, json, validateStringListJson, 'Clip protection verification failed');
  },
  tombstones(): string[] {
    const values = readList('tombstones');
    if (typeof window !== 'undefined' && values === null && ['', '.tmp'].some((suffix) => window.localStorage.getItem(`${key}.tombstones${suffix}`) !== null)) throw new Error('Invalid tombstones');
    return values ?? [];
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
    writeVerified(`${key}.tombstones`, json, validateStringListJson, 'Tombstone verification failed');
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
    return this.needsCheck() || erasureNeedsCheck || this.protectionMissing() || (typeof window !== 'undefined' && ['', '.tmp'].some((suffix) => window.localStorage.getItem(`${key}.sweep-disabled${suffix}`) !== null));
  },
  async disableSweep(fingerprint: string): Promise<void> {
    if (typeof window !== 'undefined' && window.localStorage.getItem(`${key}.sweep-disabled`) === null) writeVerified(`${key}.sweep-disabled`, fingerprint, raw, 'Sweep marker verification failed');
  },
  async recoveryIncident(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    return this.unresolvedBackupNames()[0] ?? window.localStorage.getItem(`${key}.sweep-disabled`) ?? (this.protectionMissing() ? 'protection missing' : null);
  },
  async noticeDismissed(): Promise<string | null> {
    try { return typeof window === 'undefined' ? null : window.localStorage.getItem(`${key}.notice-dismissed`); } catch { return null; }
  },
  async dismissRecoveryNotice(incident: string): Promise<void> {
    if (typeof window !== 'undefined') writeVerified(`${key}.notice-dismissed`, incident, raw, 'Notice verification failed');
  },
  async manifestReferences(path: string): Promise<boolean> {
    const json = typeof window === 'undefined' ? null : window.localStorage.getItem(key);
    const manifest = json === null ? null : JSON.parse(json);
    return Array.isArray(manifest?.stories) && manifest.stories.some((record: { media?: { relativePath?: string } } | null) => record?.media?.relativePath === path);
  },
  async writeManifest(json: string): Promise<void> {
    if (typeof window !== 'undefined') {
      writeVerified(key, json, validateManifestJson, 'Manifest verification failed');
      lastSeen = json;
      manifestNeedsCheck = false;
    }
  },
  cleanupNoteErasureFiles(): void {
    erasureNeedsCheck = false;
    if (typeof window === 'undefined') return;
    for (const name of Object.keys(window.localStorage)) {
      if (name.startsWith(`${key}.corrupt-`) && isNoteErasureFile(name)) {
        try {
          const json = window.localStorage.getItem(name);
          if (json === null) continue;
          try { validateBackupJson(json); }
          catch {
            if (!/\.bad-/.test(name)) quarantine(name, `${name}.bad-${unique()}`);
            erasureNeedsCheck = true;
            continue;
          }
          const original = name.replace(/\.bad-.*$/, '').replace(/\.note-erasure(?:\.json)?$/, '');
          const originalJson = window.localStorage.getItem(original);
          if (originalJson !== null) {
            let readable = true;
            try { validateBackupJson(originalJson); } catch { readable = false; }
            if (readable) {
              if (backupCovers(originalJson, json)) {
                verify(original, originalJson, validateBackupJson, 'Backup verification failed');
                window.localStorage.removeItem(name);
              } else quarantine(name, `${key}.corrupt-${unique()}`);
              continue;
            }
            quarantine(original, `${key}.corrupt-${unique()}`);
          }
          verify(name, json, validateBackupJson, 'Backup verification failed');
          window.localStorage.setItem(original, json);
          verify(original, json, validateBackupJson, 'Backup verification failed');
          window.localStorage.removeItem(name);
        } catch { erasureNeedsCheck = true; }
      }
    }
  },
  noteErasureNeedsCheck(): boolean { return erasureNeedsCheck; },
  async removeStoryNotes(ids: string[]): Promise<string[]> {
    if (typeof window === 'undefined') return ids;
    const pending = new Set<string>();
    this.cleanupNoteErasureFiles();
    for (const name of Object.keys(window.localStorage).filter((name) => name.startsWith(`${key}.corrupt-`) && isNoteErasureFile(name))) try {
      const result = removeStoryNotesFromBackup(window.localStorage.getItem(name) ?? '', ids);
      for (const id of [...result.pendingIds, ...result.scrubbedIds]) pending.add(id);
    } catch { for (const id of ids) pending.add(id); }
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
        writeVerified(name, result.json, validateBackupJson, 'Story note erasure failed', temporary);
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
