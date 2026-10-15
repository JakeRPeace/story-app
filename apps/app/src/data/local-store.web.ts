const key = 'familystory.localStories.v1';

export const localStore = {
  /** Read the A-06 manifest containing relative media paths. */
  async readManifest(): Promise<string | null> {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  },

  /** A-06: atomically replace the manifest with one localStorage write. */
  async writeManifest(json: string): Promise<void> {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, json);
  },

  /** Web uses sample clips; A-06 file imports are unavailable here. */
  async importClip(_sourceUri: string, _storyId: string): Promise<string> {
    return '';
  },

  /** Web sample clips have no A-06 relative file path to resolve. */
  resolveClipUri(_relativePath: string): string | undefined {
    return undefined;
  },

  /** Web sample clips have no A-06 local media to delete. */
  deleteClip(_relativePath: string): void {},
};
