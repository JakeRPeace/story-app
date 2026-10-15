import type { PendingTake } from './local-manifest-core';

const key = 'familystory.localStories.v1';
let lastSeen: string | null | undefined;

function readList(name: string): string[] | null {
  try {
    const values: unknown = typeof window === 'undefined' ? null : JSON.parse(window.localStorage.getItem(`${key}.${name}`) ?? 'null');
    return Array.isArray(values) && values.every((value) => typeof value === 'string') ? values : null;
  } catch { return null; }
}

const protectionExpected = () => typeof window !== 'undefined' && ['protected-clips', 'protected-clips-expected']
  .some((name) => window.localStorage.getItem(`${key}.${name}`) !== null);

export const localStore = {
  get mergeBeforeWrite() {
    return typeof window !== 'undefined' && window.localStorage.getItem(key) !== lastSeen;
  },
  subscribe(listener: () => void) {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (event) => {
      if (event.key === key || event.key === null) listener();
    });
  },
  cacheFileName(_uri: string): string | undefined { return undefined; },
  pendingTakeUri(_take: PendingTake): string { return ''; },
  readPendingTake(): PendingTake | null { return null; },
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
    return Object.keys(window.localStorage).filter((name) => name.startsWith(`${key}.corrupt-`) && (includeResolved || !resolved.includes(name))).sort().reverse();
  },
  async listCorruptBackups(includeResolved = false): Promise<{ name: string; json: string }[]> {
    return this.unresolvedBackupNames(includeResolved).map((name) => ({ name, json: window.localStorage.getItem(name)! }));
  },
  async clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void> {
    if (typeof window === 'undefined') return;
    const unresolved = this.unresolvedBackupNames();
    const resolved = this.unresolvedBackupNames(true).filter((name) => !unresolved.includes(name));
    window.localStorage.setItem(`${key}.backups-resolved`, JSON.stringify([...new Set([...resolved, ...names])]));
    if (enableSweep && !this.corruptBackupExists()) window.localStorage.removeItem(`${key}.sweep-disabled`);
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
    const json = JSON.stringify(paths.filter((path) => this.resolveClipUri(path)));
    window.localStorage.setItem(`${key}.protected-clips`, json);
    if (window.localStorage.getItem(`${key}.protected-clips`) !== json) throw new Error('Clip protection verification failed');
  },
  tombstones(): string[] {
    const values: unknown = typeof window === 'undefined' ? [] : JSON.parse(window.localStorage.getItem(`${key}.tombstones`) ?? '[]');
    if (!Array.isArray(values) || values.some((value) => typeof value !== 'string')) throw new Error('Invalid tombstones');
    return values;
  },
  async appendTombstones(values: string[]): Promise<void> {
    if (typeof window === 'undefined' || !values.length) return;
    const json = JSON.stringify([...new Set([...this.tombstones(), ...values])]);
    window.localStorage.setItem(`${key}.tombstones`, json);
    if (window.localStorage.getItem(`${key}.tombstones`) !== json) throw new Error('Tombstone verification failed');
  },
  olderRecordingsBytes(_referenced: Set<string>): number { return 0; },
  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackupNames(includeResolved).length > 0;
  },
  sweepDisabled(): boolean {
    return this.protectionMissing() || (typeof window !== 'undefined' && window.localStorage.getItem(`${key}.sweep-disabled`) !== null);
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
  async moveClipIn(_sourceUri: string, _storyId: string): Promise<string> {
    throw new Error('Clips are not stored on web');
  },
  sourceExists(_sourceUri: string): boolean { return false; },
  deleteSource(_sourceUri: string): void {},
  listClipPaths(): string[] { return []; },
  resolveClipUri(_relativePath: string): string | undefined { return undefined; },
  deleteClip(_relativePath: string): void {},
};
