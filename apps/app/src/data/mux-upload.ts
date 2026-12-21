import { safeOperationError } from './client-failure-reporting';
import { isHostedPreviewEnabled } from './hosted-preview';
import { getSupabaseClient } from './supabase-client';

export interface DirectMediaUploader {
  createUpload(input: {
    bookshelfId: string;
    bookshelfIds: string[];
    storyId: string;
    storyTitle?: string;
    /** Optional sanitized listener note (migration 0027); never sent to Mux metadata or logs. */
    storyNote?: string | null;
    /** Book/Personal selection (migration 0019). Never cover URLs. */
    storyType?: 'book-reading' | 'personal';
    bookTitle?: string | null;
    author?: string | null;
    prompt?: string | null;
    /** Multi-segment recordings only (migration 0020): one Mux upload per segment, in play order. */
    segmentCount?: number;
    segmentIndex?: number;
  }): Promise<DirectMediaUpload>;
}

export type DirectMediaUpload =
  | { uploadId: string; url: string; alreadyUploaded: false }
  | { uploadId: string; assetId: string; alreadyUploaded: true };

/** Creates or reuses a private, signed-policy Mux upload for the synthetic preview. */
export const muxUploader: DirectMediaUploader = {
  async createUpload(input) {
    if (!isHostedPreviewEnabled() || process.env.EXPO_PUBLIC_MUX_UPLOAD !== 'on') {
      throw new Error('Mux uploads are disabled');
    }
    try {
      const client = await getSupabaseClient();
      const { storyNote, ...rest } = input;
      const { data, error } = await client.functions.invoke('mux-upload', {
        body: {
          ...rest,
          storyTitle: rest.storyTitle ?? null,
          ...(storyNote ? { storyNote } : {}),
        },
      });
      if (error) throw error;
      if (typeof data?.uploadId !== 'string') throw new Error('Invalid upload response');
      if (typeof data.url === 'string') {
        if (new URL(data.url).protocol !== 'https:') throw new Error();
        return { uploadId: data.uploadId, url: data.url, alreadyUploaded: false };
      }
      if (data.url == null && typeof data.assetId === 'string' && data.assetId.length > 0) {
        return { uploadId: data.uploadId, assetId: data.assetId, alreadyUploaded: true };
      }
      throw new Error();
    } catch (error) {
      throw safeOperationError('Mux upload is unavailable', 'createUpload', error);
    }
  },
};
