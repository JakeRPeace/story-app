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
  corruptBackupExists(): boolean {
    if (typeof window === 'undefined') return false;
    for (let index = 0; index < window.localStorage.length; index++) {
      if (window.localStorage.key(index)?.startsWith(`${key}.corrupt`)) return true;
    }
    return false;
  },
  sweepDisabled(): boolean {
    return typeof window !== 'undefined' && window.localStorage.getItem(`${key}.sweep-disabled`) !== null;
  },
  async disableSweep(fingerprint: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(`${key}.sweep-disabled`, fingerprint);
  },
  async recoveryIncident(): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    const backups: string[] = [];
    for (let index = 0; index < window.localStorage.length; index++) {
      const name = window.localStorage.key(index);
      if (name?.startsWith(`${key}.corrupt-`)) backups.push(name);
    }
    return backups.sort().at(-1) ?? window.localStorage.getItem(`${key}.sweep-disabled`);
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
  async copyClipIn(_sourceUri: string, _storyId: string): Promise<string> {
    throw new Error('Clips are not stored on web');
  },
  deleteSource(_sourceUri: string): void {},
  listClipPaths(): string[] { return []; },
  resolveClipUri(_relativePath: string): string | undefined { return undefined; },
  deleteClip(_relativePath: string): void {},
};
