import { Asset } from 'expo-asset';
import { assertHostedSampleModule } from './hosted-preview';
import type { StoryMediaSource } from './story-media';

/** Web cannot record, so previews upload only the bundled synthetic card, even with EXPO_PUBLIC_CAMERA_UPLOAD=on. */
export function storyMediaFiles(source: StoryMediaSource): (() => Promise<ArrayBuffer>)[] {
  assertHostedSampleModule(source);
  return [async () => {
    const response = await fetch(Asset.fromModule(source).uri);
    if (!response.ok) throw new Error('Sample recording unavailable');
    return response.arrayBuffer();
  }];
}

/** Web has no camera files to stream; the sample uploads through readFile. */
export async function uploadStoryMediaFile(): Promise<void> {
  throw new Error('Recording unavailable');
}
