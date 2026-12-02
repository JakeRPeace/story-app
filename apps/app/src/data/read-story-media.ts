import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { assertHostedMediaSource } from './hosted-preview';
import { localStore } from './local-store';
import { STORY_MEDIA_MAX_BYTES, STORY_MEDIA_TOO_LONG_MESSAGE, type StoryMediaSource } from './story-media';

/**
 * One byte reader per upload segment, in play order. The bundled sample is always allowed; camera
 * segments (document-relative paths resolved and integrity-checked by the local store) only when
 * assertHostedMediaSource accepts them, i.e. EXPO_PUBLIC_CAMERA_UPLOAD=on. Sizes are checked up
 * front so an oversize segment is rejected before anything is reserved or uploaded.
 */
export function storyMediaFiles(source: StoryMediaSource): (() => Promise<ArrayBuffer>)[] {
  assertHostedMediaSource(source);
  const read = async (file: File) => {
    if (!file.exists || file.size <= 0) throw new Error('Recording size unavailable');
    if (file.size > STORY_MEDIA_MAX_BYTES) throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
    return file.arrayBuffer();
  };
  if (typeof source === 'object') {
    const segments = source.relativePaths.map((path) => {
      const uri = localStore.resolveClipUri(path);
      if (!uri) throw new Error('Recording unavailable');
      const file = new File(uri);
      if (!file.exists || file.size <= 0) throw new Error('Recording size unavailable');
      if (file.size > STORY_MEDIA_MAX_BYTES) throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
      return file;
    });
    return segments.map((file) => () => read(file));
  }
  return [async () => {
    const asset = Asset.fromModule(source);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('Recording unavailable');
    return read(new File(asset.localUri));
  }];
}
