import { backupCovers, backupWithoutStoryContent, capTombstones, checkProtection, fileReferences, inspectPendingStoryRemovals, manifestRevision, ManifestConflictError, pruneTombstones, rebuildTombstones, validateBackupJson, validateManifestJson, validateStoryRemovalMarkersJson, validateStringListJson, type PendingTake, type ProtectionList, type StoryRemoval, type StoryRemovalMarker } from './local-manifest-core';

const key = 'familystory.localStories.v1';
const checkKey = `${key}.protection-needs-check`;
const backupMigrationCheckKey = `${key}.backup-migration-needs-check`;
let manifestNeedsCheck = false;
let backupMigrationNeedsCheck = false;
let manifestWriteLockHeld = false;
const unreadableLists = new Set<string>();
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const raw = (_json: string) => {};
const parseFailedMarker = () => JSON.stringify({ quarantined: true, reason: 'parse-failed', at: new Date().toISOString() });

function parseFailedBackupKey(name: string): string {
  if (name.startsWith(`${key}.corrupt-`) && /\.json\.bad-[^.]+$/.test(name)) return name;
  const base = name.startsWith(`${key}.corrupt-`)
    ? name.replace(/\.tmp(?:\.bad-.*)?$/, '').replace(/\.bad-.*$/, '').replace(/\.json$/, '')
    : `${key}.corrupt-${unique()}`;
  return `${base}.json.bad-${unique()}`;
}

function verify(name: string, json: string, validate: (json: string) => void, message: string) {
  const stored = window.localStorage.getItem(name);
  if (stored !== json) throw new Error(message);
  validate(stored);
}

function quarantine(name: string, backup: string): void {
  let contents = window.localStorage.getItem(name);
  if (contents === null) return;
  const manifestSource = name === key || name === `${key}.tmp` || name.startsWith(`${key}.corrupt-`);
  let target = backup;
  if (manifestSource) {
    try {
      JSON.parse(contents);
      contents = backupWithoutStoryContent(contents);
    } catch {
      contents = parseFailedMarker();
      target = parseFailedBackupKey(backup.startsWith(`${key}.corrupt-`) ? backup : name);
    }
  }
  // Markers and retained raw stages are both read back and parsed before the
  // source is removed. Pending-take quarantine is intentionally left intact.
  window.localStorage.setItem(target, contents);
  let validate = raw;
  try { JSON.parse(contents); validate = JSON.parse; } catch { /* Preserve unreadable non-manifest bytes exactly. */ }
  verify(target, contents, validate, 'Quarantine verification failed');
  window.localStorage.removeItem(name);
}

function writeVerified(name: string, json: string, validate: (json: string) => void, message: string, temporary = `${name}.tmp`, beforeCommit?: () => void) {
  validate(json);
  const previous = window.localStorage.getItem(name);
  if (window.localStorage.getItem(temporary) !== null) {
    let readable = false, covered = false, parseFailed = false;
    try {
      const staged = window.localStorage.getItem(temporary)!;
      try { JSON.parse(staged); } catch { parseFailed = true; }
      validateBackupJson(staged);
      readable = true;
      if ((name === key || name.startsWith(`${key}.corrupt-`)) && previous !== null) {
        verify(name, previous, validateBackupJson, message);
        covered = backupCovers(previous, staged, name === key);
      }
    } catch { /* Preserve malformed bytes outside backup discovery. */ }
    const manifestTarget = name === key || name.startsWith(`${key}.corrupt-`);
    const backup = manifestTarget && parseFailed ? `${key}.corrupt-${unique()}.json.bad-${unique()}`
      : manifestTarget && readable ? `${key}.corrupt-${unique()}` : `${temporary}.bad-${unique()}`;
    if (covered) window.localStorage.removeItem(temporary);
    else quarantine(temporary, backup);
  }
  window.localStorage.setItem(temporary, json);
  verify(temporary, json, validate, message);
  // setItem replaces a single key atomically; the verified stage also survives
  // quota errors or an interrupted read-back of the committed value.
  try {
    beforeCommit?.();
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

async function writeManifestValue(json: string, expectedRevision?: number, repairOriginal?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const commit = () => {
    const current = window.localStorage.getItem(key);
    const revision = manifestRevision(current);
    if ((expectedRevision !== undefined && revision !== expectedRevision) ||
      (repairOriginal !== undefined && current !== repairOriginal)) throw new ManifestConflictError();
    if (current !== null && current !== repairOriginal && inspectPendingStoryRemovals(current).unreadableCount > 0) throw new Error('Pending Story removals need Repair');
    if (inspectPendingStoryRemovals(json).unreadableCount > 0) throw new Error('Invalid pending Story removals');
    const committed = JSON.stringify({ ...JSON.parse(json), revision: revision + 1 });
    try {
      writeVerified(key, committed, validateManifestJson, 'Manifest verification failed', `${key}.tmp`, () => {
        // Recheck after staging, immediately before replacing the live value.
        if (window.localStorage.getItem(key) !== current) throw new ManifestConflictError();
      });
    } catch (error) {
      if (error instanceof ManifestConflictError && window.localStorage.getItem(`${key}.tmp`) === committed) window.localStorage.removeItem(`${key}.tmp`);
      throw error;
    }
    manifestNeedsCheck = false;
  };
  // Serialize the synchronous CAS/staging section across browser tabs. The
  // revision check also detects writes made before acquiring the lock.
  if (manifestWriteLockHeld) commit();
  else if (typeof navigator !== 'undefined' && navigator.locks) await navigator.locks.request(`${key}.write`, commit);
  else commit();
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

function removalMarkerCandidates() {
  if (typeof window === 'undefined') return { markers: [] as StoryRemovalMarker[], invalid: false, invalidMain: false };
  const names = [`${key}.story-removals`, `${key}.story-removals.tmp`, ...quarantinedKeys('story-removals')];
  const markers: StoryRemovalMarker[] = [];
  let invalid = false, invalidMain = false, invalidTemporary = false;
  for (const name of names) {
    let text: string | null;
    try { text = window.localStorage.getItem(name); }
    catch { if (name.includes('.tmp')) invalidTemporary = true; else { invalid = true; invalidMain = true; } continue; }
    if (text === null) continue;
    try {
      const values: unknown = JSON.parse(text);
      validateStoryRemovalMarkersJson(JSON.stringify(values));
      markers.push(...values as StoryRemovalMarker[]);
    } catch {
      if (name.includes('.tmp')) invalidTemporary = true;
      else { invalid = true; invalidMain = true; }
    }
  }
  return { markers, invalid, invalidMain, invalidTemporary };
}

const protectionExpected = () => typeof window !== 'undefined' && ['protected-clips', 'protected-clips.tmp', 'protected-clips-expected']
  .some((name) => window.localStorage.getItem(`${key}.${name}`) !== null);

function pendingProtectionLists(): ProtectionList[] {
  if (typeof window === 'undefined' || [checkKey, `${checkKey}.tmp`].every((name) => window.localStorage.getItem(name) === null)) return [];
  const names = readList('protection-needs-check');
  if (names?.length && names.every((name) => name === 'protected-clips' || name === 'tombstones' || name === 'story-removals')) return names as ProtectionList[];
  return ['protected-clips', 'tombstones', 'story-removals'];
}

export const localStore = {
  mergeBeforeWrite: true,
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
  pendingTakeMarkerExists(): boolean { return false; },
  async quarantinePendingTake(): Promise<void> {},
  pendingTakeFilesExist(_take: PendingTake): boolean { return false; },
  async writePendingTake(_take: PendingTake): Promise<void> {},
  clearPendingTake(): void {},
  deletePendingTakeFiles(_take: PendingTake): void {},
  deletePendingTakeTemporary(_take: PendingTake): void {},
  sweepCameraCache(): number | undefined { return undefined; },
  async readManifest(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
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
            let parseFailed = false;
            try { validateManifestJson(staged); } catch { valid = false; try { JSON.parse(staged); } catch { parseFailed = true; } }
            if (valid && backupCovers(json, staged, true)) {
              verify(key, json, validateManifestJson, 'Manifest verification failed');
              window.localStorage.removeItem(`${key}.tmp`);
            } else quarantine(`${key}.tmp`, valid ? `${key}.corrupt-${unique()}`
              : parseFailed ? `${key}.corrupt-${unique()}.json.bad-${unique()}` : `${key}.tmp.bad-${unique()}`);
          }
        } catch { manifestNeedsCheck = true; return json; }
      }
      if (name !== key) {
        quarantine(key, `${key}.corrupt-${unique()}`);
        verify(name, json, validateManifestJson, 'Manifest verification failed');
        window.localStorage.setItem(key, json);
        verify(key, json, validateManifestJson, 'Manifest verification failed');
        window.localStorage.removeItem(name);
      }
      manifestNeedsCheck = inspectPendingStoryRemovals(json).unreadableCount > 0;
      return json;
    }
    manifestNeedsCheck = unreadable;
    if (invalid !== undefined) return invalid;
    if (unreadable) throw new Error('Manifest unreadable');
    return null;
  },
  async quarantineManifest(json: string): Promise<void> {
    if (typeof window === 'undefined') return;
    manifestNeedsCheck = true;
    for (const name of [key, `${key}.tmp`]) quarantine(name, `${key}.corrupt-${unique()}`);
    void json;
  },
  unresolvedBackupNames(includeResolved = false): string[] {
    if (typeof window === 'undefined') return [];
    let resolved: string[] = [];
    resolved = readList('backups-resolved') ?? [];
    return Object.keys(window.localStorage).filter((name) => name.startsWith(`${key}.corrupt-`) && !name.includes('.tmp.bad-') && (includeResolved || !resolved.includes(name))).sort().reverse();
  },
  async migrateBackups(repair = false): Promise<void> {
    if (typeof window === 'undefined') return;
    const alreadyPending = backupMigrationNeedsCheck || window.localStorage.getItem(backupMigrationCheckKey) !== null;
    let migrationFailed = false;
    for (const name of this.unresolvedBackupNames(true)) {
      const main = name.endsWith('.tmp') ? name.slice(0, -4) : name;
      let json: string | null, next: string;
      try {
        if (main !== name && window.localStorage.getItem(main) !== null) continue;
        json = window.localStorage.getItem(name);
      } catch { continue; } // A failed read keeps the source bytes untouched.
      if (json === null || name.includes('.bad-')) continue;
      try { next = backupWithoutStoryContent(json); }
      catch {
        try {
          await this.disableSweep('unreadable-backup');
          quarantine(name, `${name}.bad-${unique()}`);
        } catch { migrationFailed = true; }
        continue;
      }
      try {
        if (next !== json || window.localStorage.getItem(`${name}.tmp`) !== null) {
          writeVerified(name, next, validateBackupJson, 'Backup verification failed');
        }
        if (main !== name) {
          verify(name, next, validateBackupJson, 'Backup verification failed');
          window.localStorage.setItem(main, next);
          verify(main, next, validateBackupJson, 'Backup verification failed');
          window.localStorage.removeItem(name);
        }
      } catch { migrationFailed = true; /* The original or verified stage remains for Repair. */ }
    }
    backupMigrationNeedsCheck = migrationFailed || (alreadyPending && !repair);
    if (migrationFailed) {
      try { writeVerified(backupMigrationCheckKey, '1', (stored) => { if (stored !== '1') throw new Error('Invalid backup migration marker'); }, 'Backup migration marker verification failed'); }
      catch { /* The in-memory check remains active for this launch. */ }
    } else if (repair) backupMigrationNeedsCheck = false;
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
    return manifestNeedsCheck || backupMigrationNeedsCheck || (typeof window !== 'undefined' && ([checkKey, `${checkKey}.tmp`, backupMigrationCheckKey].some((name) => window.localStorage.getItem(name) !== null) ||
      unreadableLists.has('tombstones') || unreadableLists.has('protected-clips') || unreadableLists.has('story-removals')));
  },
  unreadableProtectionLists(): ProtectionList[] {
    return [...unreadableLists].filter((name): name is ProtectionList => name === 'protected-clips' || name === 'tombstones' || name === 'story-removals');
  },
  async quarantineProtection(names: ProtectionList[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const json = JSON.stringify([...new Set([...pendingProtectionLists(), ...names])]);
    writeVerified(checkKey, json, validateStringListJson, 'Protection check verification failed');
    for (const name of names) for (const suffix of ['', '.tmp']) {
      const original = `${key}.${name}${suffix}`;
      quarantine(original, `${key}.${name}${suffix}.bad-${unique()}`);
    }
  },
  async repairProtection(current: unknown[]): Promise<void> {
    if (typeof window === 'undefined') return;
    await this.migrateBackups(true);
    const referenced = fileReferences(current);
    const markerHealth = removalMarkerCandidates();
    const pending = [...pendingProtectionLists(), ...[...unreadableLists].filter((name): name is ProtectionList => name === 'tombstones' || name === 'protected-clips' || name === 'story-removals')];
    // Keep the readable skip list until both replacement lists are verified.
    await this.quarantineProtection([...new Set<ProtectionList>([...pending, 'tombstones', 'story-removals'])]);
    await this.writeProtectedClips(this.listClipPaths().filter((path) => !referenced.has(path)));
    const quarantined = quarantinedKeys('tombstones').map((name) => ({ json: window.localStorage.getItem(name) ?? '' }));
    const backups = await this.listCorruptBackups(true);
    const rebuiltTombstones = rebuildTombstones(current, this.tombstones(), quarantined, backups);
    await this.writeTombstones(rebuiltTombstones, false, current);
    const rebuiltMarkers = new Map<string, StoryRemovalMarker>();
    const currentMarkers = current.flatMap(record => {
      const item = record as { id?: unknown; removedAt?: unknown } | null;
      if (typeof item?.id !== 'string') return [];
      if (typeof item.removedAt === 'string') return [{ id: item.id, removedAt: item.removedAt }];
      return markerHealth.invalidMain ? [{ id: item.id, removedAt: new Date().toISOString() }] : [];
    });
    for (const marker of [...markerHealth.markers, ...currentMarkers]) {
      const prior = rebuiltMarkers.get(marker.id);
      if (!prior || Date.parse(marker.removedAt) > Date.parse(prior.removedAt)) rebuiltMarkers.set(marker.id, marker);
    }
    await this.writeRemovalMarkers([...rebuiltMarkers.values()]);
    for (const name of ['tombstones', 'protected-clips', 'story-removals'] as const) for (const storedKey of quarantinedKeys(name)) window.localStorage.removeItem(storedKey);
    unreadableLists.delete('tombstones');
    unreadableLists.delete('protected-clips');
    unreadableLists.delete('story-removals');
    this.removalMarkers();
    this.tombstones();
    window.localStorage.removeItem(checkKey);
    window.localStorage.removeItem(`${checkKey}.tmp`);
    if (!backupMigrationNeedsCheck) window.localStorage.removeItem(backupMigrationCheckKey);
  },
  async applyPendingStoryRemovals(entries: StoryRemoval[], current: unknown[], originalManifest: string): Promise<void> {
    const json = await this.readManifest();
    if (json !== originalManifest) throw new Error('Manifest changed during Repair');
    const manifest = JSON.parse(json);
    if (!Array.isArray(manifest?.stories)) throw new Error('Manifest unreadable');
    const records = [...manifest.stories, ...current];
    const liveIds = new Set(manifest.stories.map((record: { id?: unknown } | null) => record?.id));
    const deleted = entries.filter((entry) => !entry.mediaOnly && !liveIds.has(entry.id));
    const removals = deleted.map((entry) => entry.id);
    await this.writeTombstones([...this.tombstones(), ...removals], false, records);
  },
  async completePendingStoryRemovalRepair(originalManifest: string, rawValue: string, nextManifest: string): Promise<void> {
    const current = window.localStorage.getItem(key);
    if (current === null || current !== originalManifest || inspectPendingStoryRemovals(current).rawValue !== rawValue) throw new Error('Manifest changed during Repair');
    if (inspectPendingStoryRemovals(nextManifest).unreadableCount > 0) throw new Error('Invalid repaired manifest');
    const quarantine = `${key}.pending-story-removals.bad-${unique()}.json`;
    writeVerified(quarantine, rawValue, (stored) => { JSON.parse(stored); }, 'Removal quarantine verification failed');
    if (window.localStorage.getItem(key) !== originalManifest) throw new Error('Manifest changed during Repair');
    await writeManifestValue(nextManifest, manifestRevision(originalManifest), originalManifest);
    manifestNeedsCheck = false;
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

  async writeTombstones(values: string[], prune = false, current: unknown[] = [], expectedManifest?: string | null): Promise<void> {
    if (typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(key);
    if (expectedManifest !== undefined && stored !== expectedManifest) throw new ManifestConflictError();
    const manifest = stored === null ? null : JSON.parse(stored);
    if (manifest !== null && !Array.isArray(manifest?.stories)) throw new Error('Manifest unreadable');
    const records = [...current, ...(manifest?.stories ?? [])];
    const pending = this.readPendingTake();
    const paths = this.listClipPaths();
    const backups = prune ? await this.listCorruptBackups(true) : [];
    if (expectedManifest !== undefined && window.localStorage.getItem(key) !== expectedManifest) throw new ManifestConflictError();
    const entries = prune ? pruneTombstones(values, paths, backups, records, pending) : values;
    const json = JSON.stringify(capTombstones(entries, paths, records, pending));
    writeVerified(`${key}.tombstones`, json, validateStringListJson, 'Tombstone verification failed');
  },
  async appendTombstones(values: string[], expectedManifest?: string | null): Promise<boolean> {
    const protection = await checkProtection(this);
    if (protection.needsCheck) return false;
    if (typeof window === 'undefined') return true;
    const append = async () => {
      if (expectedManifest !== undefined && window.localStorage.getItem(key) !== expectedManifest) return false;
      if (!values.length) return true;
      try { await this.writeTombstones([...protection.tombstones, ...values], true, [], expectedManifest); }
      catch (error) { if (error instanceof ManifestConflictError) return false; throw error; }
      return true;
    };
    if (manifestWriteLockHeld) return append();
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request(`${key}.write`, append);
    return append();
  },

  hasManifestWriteLock(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.locks;
  },

  async withManifestWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const run = async () => {
      const wasHeld = manifestWriteLockHeld;
      manifestWriteLockHeld = true;
      try { return await operation(); }
      finally { manifestWriteLockHeld = wasHeld; }
    };
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request(`${key}.write`, run);
    return run();
  },

  removalMarkers(): StoryRemovalMarker[] {
    if (typeof window === 'undefined') return [];
    unreadableLists.delete('story-removals');
    const result = removalMarkerCandidates();
    if (result.invalid) unreadableLists.add('story-removals');
    if (result.invalid) throw new Error('Invalid Story removal markers');
    const newest = new Map<string, StoryRemovalMarker>();
    for (const marker of result.markers) {
      const previous = newest.get(marker.id);
      if (!previous || Date.parse(marker.removedAt) > Date.parse(previous.removedAt)) newest.set(marker.id, marker);
    }
    return [...newest.values()];
  },

  async writeRemovalMarkers(markers: StoryRemovalMarker[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const newest = new Map<string, StoryRemovalMarker>();
    for (const marker of markers) {
      validateStoryRemovalMarkersJson(JSON.stringify([marker]));
      const previous = newest.get(marker.id);
      if (!previous || Date.parse(marker.removedAt) > Date.parse(previous.removedAt)) {
        newest.set(marker.id, { id: marker.id, removedAt: new Date(marker.removedAt).toISOString() });
      }
    }
    writeVerified(`${key}.story-removals`, JSON.stringify([...newest.values()]), validateStoryRemovalMarkersJson,
      'Story removal marker verification failed');
    for (const name of quarantinedKeys('story-removals')) window.localStorage.removeItem(name);
  },

  async addRemovalMarker(marker: StoryRemovalMarker): Promise<void> {
    const current = this.removalMarkers();
    const previous = current.find((entry) => entry.id === marker.id);
    try {
      await this.writeRemovalMarkers([...current.filter((entry) => entry.id !== marker.id),
        previous && Date.parse(previous.removedAt) > Date.parse(marker.removedAt) ? previous : marker]);
    } catch (error) {
      try { if (this.removalMarkers().some((entry) => entry.id === marker.id)) return; } catch { /* Fail closed. */ }
      throw error;
    }
  },

  async clearRemovalMarker(id: string): Promise<void> {
    await this.writeRemovalMarkers(this.removalMarkers().filter((marker) => marker.id !== id));
  },
  olderRecordingsBytes(_referenced: Set<string>): number { return 0; },
  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackupNames(includeResolved).length > 0;
  },
  sweepDisabled(): boolean {
    return this.needsCheck() || this.protectionMissing() || (typeof window !== 'undefined' && ['', '.tmp'].some((suffix) => window.localStorage.getItem(`${key}.sweep-disabled${suffix}`) !== null));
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
    return Array.isArray(manifest?.stories) && manifest.stories.some((record: unknown) => fileReferences([record]).has(path));
  },
  async writeManifest(json: string, expectedRevision?: number): Promise<void> {
    await writeManifestValue(json, expectedRevision);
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
