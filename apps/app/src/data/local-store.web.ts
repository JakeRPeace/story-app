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
    window.localStorage.setItem(`${key}.corrupt-${Date.now()}`, json);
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
  async manifestReferences(path: string): Promise<boolean> {
    return typeof window !== 'undefined' && !!window.localStorage.getItem(key)?.includes(path);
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
