import { Asset } from 'expo-asset';
import { assertHostedSampleModule } from './hosted-preview';

/** Web previews upload only the bundled synthetic card, never camera media. */
export function storyMediaFiles(source: number): (() => Promise<ArrayBuffer>)[] {
  assertHostedSampleModule(source);
  return [async () => {
    const response = await fetch(Asset.fromModule(source).uri);
    if (!response.ok) throw new Error('Sample recording unavailable');
    return response.arrayBuffer();
  }];
}
