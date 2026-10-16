import { isHostedPreviewEnabled } from './hosted-preview';
import { getSupabaseClient } from './supabase-client';

export interface DirectMediaUploader {
  createUpload(input: { bookshelfId: string; storyId: string }): Promise<{ uploadId: string; url: string }>;
}

/** Upload-session seam only; Mux finalization/webhooks/playback signing are later work. */
export const muxUploader: DirectMediaUploader = {
  async createUpload(input) {
    if (!isHostedPreviewEnabled() || process.env.EXPO_PUBLIC_MUX_UPLOAD !== 'on') {
      throw new Error('Mux uploads are disabled');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.functions.invoke('mux-upload', { body: input });
      if (error || typeof data?.uploadId !== 'string' || typeof data?.url !== 'string') throw new Error();
      return { uploadId: data.uploadId, url: data.url };
    } catch {
      throw new Error('Mux upload is unavailable');
    }
  },
};
