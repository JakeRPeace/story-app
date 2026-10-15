const key = 'familystory.localStories.v1';
let lastSeen: string | null | undefined;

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
  rememberPendingRecording(_uri?: string): void {},
  sweepCameraCache(): number | undefined { return undefined; },
  async restoreSource(_sourceUri: string): Promise<void> {},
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
  async clearRecoveryFlags(names: string[], enableSweep: boolean, deleteNames: string[] = []): Promise<void> {
    if (typeof window === 'undefined') return;
    const unresolved = this.unresolvedBackupNames();
    const resolved = this.unresolvedBackupNames(true).filter((name) => !unresolved.includes(name));
    window.localStorage.setItem(`${key}.backups-resolved`, JSON.stringify([...new Set([...resolved, ...names])]));
    for (const name of deleteNames) if (names.includes(name)) window.localStorage.removeItem(name);
    if (enableSweep && !this.corruptBackupExists()) window.localStorage.removeItem(`${key}.sweep-disabled`);
  },
  protectedClipPaths(): string[] {
    const paths: unknown = typeof window === 'undefined' ? [] : JSON.parse(window.localStorage.getItem(`${key}.protected-clips`) ?? '[]');
    if (!Array.isArray(paths) || paths.some((path) => typeof path !== 'string')) throw new Error('Invalid clip protection');
    return paths;
  },
  async writeProtectedClips(paths: string[]): Promise<void> {
    if (typeof window === 'undefined') return;
    const json = JSON.stringify(paths);
    window.localStorage.setItem(`${key}.protected-clips`, json);
    if (window.localStorage.getItem(`${key}.protected-clips`) !== json) throw new Error('Clip protection verification failed');
  },
  corruptBackupExists(includeResolved = false): boolean {
    return this.unresolvedBackupNames(includeResolved).length > 0;
  },
  sweepDisabled(): boolean {
    return typeof window !== 'undefined' && window.localStorage.getItem(`${key}.sweep-disabled`) !== null;
  },
  async disableSweep(fingerprint: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(`${key}.sweep-disabled`, fingerprint);
  },
  async recoveryIncident(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    return this.unresolvedBackupNames()[0] ?? window.localStorage.getItem(`${key}.sweep-disabled`);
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
