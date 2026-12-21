import { Asset } from 'expo-asset';
import { File, UploadTask, UploadType } from 'expo-file-system';
import { assertHostedMediaSource } from './hosted-preview';
import { safeOperationError } from './client-failure-reporting';
import { localStore } from './local-store';
import {
  STORY_MEDIA_CAMERA_MAX_BYTES,
  STORY_MEDIA_MAX_BYTES,
  STORY_MEDIA_TOO_LONG_MESSAGE,
  type StoryMediaSource,
} from './story-media';

/**
 * Largest allowed segment. With Mux on, every camera segment is streamed from disk (never read into
 * memory), so each may be as large as the recorder's 30 minute budget and storyMediaFiles also bounds
 * their sum by it. Every other file is read into memory for Storage (or the sample upload) and stays
 * at 50 MiB. Sizes are checked before anything is reserved or uploaded.
 */
function segmentLimit(source: StoryMediaSource): number {
  return typeof source === 'object' && process.env.EXPO_PUBLIC_MUX_UPLOAD === 'on'
    ? STORY_MEDIA_CAMERA_MAX_BYTES
    : STORY_MEDIA_MAX_BYTES;
}

function cameraFile(path: string, limit: number): File {
  const uri = localStore.resolveClipUri(path);
  if (!uri) throw new Error('Recording unavailable');
  const file = new File(uri);
  if (!file.exists || !Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Recording size unavailable');
  if (file.size > limit) throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
  return file;
}

/**
 * One byte reader per upload segment, in play order. The bundled sample is always allowed; camera
 * segments (document-relative paths resolved and integrity-checked by the local store) only when
 * assertHostedMediaSource accepts them, i.e. EXPO_PUBLIC_CAMERA_UPLOAD=on. Sizes are checked up
 * front so an oversize segment is rejected before anything is reserved or uploaded. A reader never
 * loads more than 50 MiB; larger single files go through uploadStoryMediaFile instead.
 */
export function storyMediaFiles(source: StoryMediaSource): (() => Promise<ArrayBuffer>)[] {
  assertHostedMediaSource(source);
  const read = async (file: File) => {
    if (!file.exists || !Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Recording size unavailable');
    if (file.size > STORY_MEDIA_MAX_BYTES) throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
    return file.arrayBuffer();
  };
  if (typeof source === 'object') {
    const limit = segmentLimit(source);
    const segments = source.relativePaths.map((path) => cameraFile(path, limit));
    // The segments of one Story share the recorder's 30 minute budget on Mux.
    if (limit === STORY_MEDIA_CAMERA_MAX_BYTES &&
      segments.reduce((total, file) => total + file.size, 0) > STORY_MEDIA_CAMERA_MAX_BYTES) {
      throw new Error(STORY_MEDIA_TOO_LONG_MESSAGE);
    }
    return segments.map((file) => () => read(file));
  }
  return [async () => {
    const asset = Asset.fromModule(source);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('Recording unavailable');
    return read(new File(asset.localUri));
  }];
}

/**
 * Streams one camera segment from disk to a Mux direct-upload URL with a native binary PUT
 * (expo-file-system's UploadTask), so the file is never loaded into JavaScript memory. Resolves only
 * on a 2xx response. Errors are replaced with a fixed message because native errors can embed the
 * URL; the upload URL is never logged.
 */
export async function uploadStoryMediaFile(
  source: StoryMediaSource,
  index: number,
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  assertHostedMediaSource(source);
  if (typeof source !== 'object' || new URL(url).protocol !== 'https:') throw new Error('Recording unavailable');
  const path = source.relativePaths[index];
  if (path === undefined) throw new Error('Recording unavailable');
  const file = cameraFile(path, segmentLimit(source));
  let status: number;
  try {
    const result = await new UploadTask(file, url, {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      headers: { 'Content-Type': 'video/mp4' },
      ...(onProgress ? {
        onProgress: ({ bytesSent, totalBytes }) => {
          if (Number.isFinite(totalBytes) && totalBytes > 0) {
            onProgress(Math.min(1, Math.max(0, bytesSent / totalBytes)));
          }
        },
      } : {}),
    }).uploadAsync();
    status = result.status;
  } catch (error) {
    throw safeOperationError('Upload failed', 'uploadMedia', error);
  }
  if (!(status >= 200 && status < 300)) throw Object.assign(new Error('Upload failed'), { phase: 'uploadMedia', status });
}
