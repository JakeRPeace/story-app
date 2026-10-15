import { File, Directory, Paths } from 'expo-file-system';

const directory = () => new Directory(Paths.document, 'stories');

const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4$/.test(path) ? new File(Paths.document, path) : undefined;

export const localStore = {
  /** Read the A-06 manifest containing relative media paths. */
  async readManifest(): Promise<string | null> {
    const file = new File(directory(), 'manifest.json');
    return file.exists ? file.text() : null;
  },

  /** A-06: atomically replace the manifest via a temporary file. */
  async writeManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const temporary = new File(dir, 'manifest.json.tmp');
    temporary.write(json);
    await temporary.move(new File(dir, 'manifest.json'), { overwrite: true });
  },

  /** A-06: copy media into app storage and return its relative path. */
  async importClip(sourceUri: string, storyId: string): Promise<string> {
    const relativePath = `stories/${storyId}.mp4`;
    const destination = clip(relativePath);
    if (!destination) throw new Error('Invalid Story id');
    directory().create({ intermediates: true, idempotent: true });
    const source = new File(sourceUri);
    if (source.uri === destination.uri) throw new Error('Expected a cache clip');
    await source.copy(destination, { overwrite: true });
    if (!destination.exists || destination.size <= 0) throw new Error('Clip copy failed');
    source.delete();
    return relativePath;
  },

  /** A-06: resolve a stored relative path only when its clip exists. */
  resolveClipUri(relativePath: string): string | undefined {
    const file = clip(relativePath);
    return file?.exists && file.size > 0 ? file.uri : undefined;
  },

  /** A-06: delete media by relative path after its manifest record is removed. */
  deleteClip(relativePath: string): void {
    const file = clip(relativePath);
    if (file?.exists) file.delete();
  },
};
