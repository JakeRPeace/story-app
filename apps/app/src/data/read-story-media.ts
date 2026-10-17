import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { assertHostedSampleModule } from './hosted-preview';
import { STORY_MEDIA_MAX_BYTES } from './story-media';

export function storyMediaFiles(source: number): (() => Promise<ArrayBuffer>)[] {
  assertHostedSampleModule(source);
  const read = async (uri: string | undefined) => {
    if (!uri) throw new Error('Recording unavailable');
    const file = new File(uri);
    if (!file.exists || file.size <= 0 || file.size > STORY_MEDIA_MAX_BYTES) throw new Error('Recording size unavailable');
    return file.arrayBuffer();
  };
  return [async () => {
    const asset = Asset.fromModule(source);
    await asset.downloadAsync();
    return read(asset.localUri ?? undefined);
  }];
}
