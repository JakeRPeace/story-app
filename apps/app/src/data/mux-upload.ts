import { isHostedPreviewEnabled } from './hosted-preview';
import { getSupabaseClient } from './supabase-client';

export interface DirectMediaUploader {
  createUpload(input: { bookshelfId: string; storyId: string }): Promise<DirectMediaUpload>;
}

export type DirectMediaUpload =
  | { uploadId: string; url: string; alreadyUploaded: false }
  | { uploadId: string; assetId: string; alreadyUploaded: true };

/** Upload-session seam only; Mux finalization/webhooks/playback signing are later work. */
export const muxUploader: DirectMediaUploader = {
  async createUpload(input) {
    if (!isHostedPreviewEnabled() || process.env.EXPO_PUBLIC_MUX_UPLOAD !== 'on') {
      throw new Error('Mux uploads are disabled');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.functions.invoke('mux-upload', { body: input });
      if (error || typeof data?.uploadId !== 'string') throw new Error();
      if (typeof data.url === 'string') {
        if (new URL(data.url).protocol !== 'https:') throw new Error();
        return { uploadId: data.uploadId, url: data.url, alreadyUploaded: false };
      }
      if (data.url == null && typeof data.assetId === 'string' && data.assetId.length > 0) {
        return { uploadId: data.uploadId, assetId: data.assetId, alreadyUploaded: true };
      }
      throw new Error();
    } catch {
      throw new Error('Mux upload is unavailable');
    }
  },
};
