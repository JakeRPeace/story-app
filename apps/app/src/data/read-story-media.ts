import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { localStore } from './local-store';
import { sampleClipByKey } from '@/fixtures/sample-media';
import { STORY_MEDIA_MAX_BYTES } from './story-media';
import type { StoryMedia } from './local-manifest-core';

export function storyMediaFiles(media: StoryMedia): (() => Promise<ArrayBuffer>)[] {
  const read = async (uri: string | undefined) => {
    if (!uri) throw new Error('Recording unavailable');
    const file = new File(uri);
    if (!file.exists || file.size <= 0 || file.size > STORY_MEDIA_MAX_BYTES) throw new Error('Recording size unavailable');
    return file.arrayBuffer();
  };
  if (media?.kind === 'file') return [() => read(localStore.resolveClipUri(media.relativePath))];
  if (media?.kind === 'segments') return media.relativePaths.map((path) => () => read(localStore.resolveClipUri(path)));
  if (media?.kind === 'sample') return [async () => {
    const asset = Asset.fromModule(sampleClipByKey[media.sampleKey]);
    await asset.downloadAsync();
    return read(asset.localUri ?? undefined);
  }];
  return [];
}
