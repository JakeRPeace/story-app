import { Asset } from 'expo-asset';
import { sampleClipByKey } from '@/fixtures/sample-media';
import type { StoryMedia } from './local-manifest-core';

/** Web previews upload only the bundled synthetic card, never camera media. */
export function storyMediaFiles(media: StoryMedia): (() => Promise<ArrayBuffer>)[] {
  if (media?.kind !== 'sample') return [];
  return [async () => {
    const response = await fetch(Asset.fromModule(sampleClipByKey[media.sampleKey]).uri);
    if (!response.ok) throw new Error('Sample recording unavailable');
    return response.arrayBuffer();
  }];
}
