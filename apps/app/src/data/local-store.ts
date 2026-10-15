/**
 * Media stays in durable Paths.document/stories, not cache. In Expo Go on iOS,
 * stories/ is included in iCloud device backup: SDK 57 exposes neither Application
 * Support nor NSURLIsExcludedFromBackupKey, and Expo Go cannot add native modules.
 * TODO(A-06): a dev build should add a small native module or config plugin to set
 * NSURLIsExcludedFromBackupKey on stories/.
 */
import { File, Directory, Paths } from 'expo-file-system';

const directory = () => new Directory(Paths.document, 'stories');
const clip = (path: string) =>
  /^stories\/[a-z0-9-]+\.mp4(?:\.tmp)?$/.test(path) ? new File(Paths.document, path) : undefined;

export const localStore = {
  mergeBeforeWrite: false,
  subscribe(_listener: () => void) {},

  async readManifest(): Promise<string | null> {
    const file = new File(directory(), 'manifest.json');
    const temporary = new File(directory(), 'manifest.json.tmp');
    const selected = file.exists ? file : temporary;
    if (!selected.exists) return null;
    const json = await selected.text();
    if (!file.exists) {
      try { JSON.parse(json); } catch { return json; }
      await temporary.move(file);
    }
    return json;
  },

  async quarantineManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const original = new File(dir, 'manifest.json');
    const selected = original.exists ? original : new File(dir, 'manifest.json.tmp');
    const size = selected.size;
    const backup = new File(dir, `manifest.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    backup.write(json);
    if (!backup.exists || backup.size !== size) throw new Error('Backup verification failed');
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(dir, name);
      if (file.exists) file.delete();
    }
  },

  unresolvedBackups(): File[] {
    const dir = directory();
    const marker = new File(dir, 'backups-resolved.json');
    let resolved: string[] = [];
    try { if (marker.exists) resolved = JSON.parse(marker.textSync()); } catch { /* Keep recovery enabled. */ }
    return dir.exists ? dir.list().filter((entry): entry is File =>
      entry instanceof File && /^manifest\.corrupt-.*\.json$/.test(entry.name) && !resolved.includes(entry.name))
      .sort((a, b) => b.name.localeCompare(a.name)) : [];
  },

  async listCorruptBackups(): Promise<{ name: string; json: string }[]> {
    return Promise.all(this.unresolvedBackups().map(async (file) => ({ name: file.name, json: await file.text() })));
  },

  async clearRecoveryFlags(): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    const names = directory().list().filter((entry) => /^manifest\.corrupt-.*\.json$/.test(entry.name)).map((entry) => entry.name);
    new File(directory(), 'backups-resolved.json').write(JSON.stringify(names));
    const marker = new File(directory(), 'sweep-disabled.json');
    if (marker.exists) marker.delete();
  },

  corruptBackupExists(): boolean {
    return this.unresolvedBackups().length > 0;
  },

  sweepDisabled(): boolean {
    return new File(directory(), 'sweep-disabled.json').exists;
  },

  async disableSweep(fingerprint: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'sweep-disabled.json').write(fingerprint);
  },

  async recoveryIncident(): Promise<string | null> {
    const dir = directory();
    const backup = this.unresolvedBackups()[0];
    if (backup) return backup.name;
    const marker = new File(dir, 'sweep-disabled.json');
    return marker.exists ? marker.text() : null;
  },

  async noticeDismissed(): Promise<string | null> {
    const marker = new File(directory(), 'notice-dismissed.json');
    return marker.exists ? marker.text() : null;
  },

  async dismissRecoveryNotice(incident: string): Promise<void> {
    directory().create({ intermediates: true, idempotent: true });
    new File(directory(), 'notice-dismissed.json').write(incident);
  },

  async manifestReferences(path: string): Promise<boolean> {
    for (const name of ['manifest.json', 'manifest.json.tmp']) {
      const file = new File(directory(), name);
      if (file.exists) {
        const manifest = JSON.parse(await file.text());
        if (Array.isArray(manifest?.stories) && manifest.stories.some((record: { media?: { relativePath?: string } } | null) => record?.media?.relativePath === path)) return true;
      }
    }
    return false;
  },

  async writeManifest(json: string): Promise<void> {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const temporary = new File(dir, 'manifest.json.tmp');
    temporary.write(json);
    // Leave the temporary manifest available for recovery if promotion fails.
    await temporary.move(new File(dir, 'manifest.json'), { overwrite: true });
    const leftover = new File(dir, 'manifest.json.tmp');
    if (leftover.exists) leftover.delete();
  },

  async copyClipIn(sourceUri: string, storyId: string): Promise<string> {
    const takeId = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const relativePath = `stories/${storyId}-${takeId}.mp4`;
    const destination = clip(relativePath);
    const temporary = clip(`${relativePath}.tmp`);
    if (!destination || !temporary) throw new Error('Invalid Story id');
    directory().create({ intermediates: true, idempotent: true });
    try {
      await new File(sourceUri).copy(temporary);
      if (!temporary.exists || temporary.size <= 0) throw new Error('Clip copy failed');
      await temporary.move(destination);
      return relativePath;
    } catch (error) {
      if (temporary.exists) temporary.delete();
      if (destination.exists) destination.delete();
      throw error;
    }
  },

  deleteSource(sourceUri: string): void {
    const source = new File(sourceUri);
    if (source.exists) source.delete();
  },

  listClipPaths(): string[] {
    const dir = directory();
    return dir.exists ? dir.list().filter((entry) => entry instanceof File && /\.mp4(?:\.tmp)?$/.test(entry.name))
      .map((entry) => `stories/${entry.name}`) : [];
  },

  resolveClipUri(relativePath: string): string | undefined {
    const file = clip(relativePath);
    return file?.exists && file.size > 0 ? file.uri : undefined;
  },

  deleteClip(relativePath: string): void {
    const file = clip(relativePath);
    if (file?.exists) file.delete();
  },
};
