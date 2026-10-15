const key = 'familystory.localStories.v1';

export const localStore = {
  mergeBeforeWrite: true,
  subscribe(listener: () => void) {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (event) => {
      if (event.key === key || event.key === null) listener();
    });
  },
  async readManifest(): Promise<string | null> {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  },
  async quarantineManifest(json: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(`${key}.corrupt`, json);
  },
  async writeManifest(json: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, json);
  },
  async copyClipIn(_sourceUri: string, _storyId: string): Promise<string> {
    throw new Error('Clips are not stored on web');
  },
  deleteSource(_sourceUri: string): void {},
  listClipPaths(): string[] { return []; },
  resolveClipUri(_relativePath: string): string | undefined { return undefined; },
  deleteClip(_relativePath: string): void {},
};
