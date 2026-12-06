import { randomUUID } from 'expo-crypto';

import { getSupabaseClient } from '@/data/supabase-client';

const BUCKET = 'child-photos';
const PHOTO_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
const SIGNED_URL_SECONDS = 300;

type PhotoRow = { photo_path?: string | null; previous_photo_path?: string | null };

function photoRow(data: unknown): PhotoRow | undefined {
  return Array.isArray(data) ? data[0] as PhotoRow | undefined : undefined;
}

/** Short-lived signed URL for the current child photo. Public URLs are never used. */
export async function signedChildPhotoUrl(path: string | undefined): Promise<string | undefined> {
  if (!path || !PHOTO_PATH.test(path)) return undefined;
  try {
    const client = await getSupabaseClient();
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error || !data?.signedUrl) return undefined;
    return data.signedUrl;
  } catch {
    return undefined;
  }
}

export async function uploadChildPhoto(bookshelfId: string, childId: string, bytes: Uint8Array): Promise<string> {
  const photoId = randomUUID();
  const path = `${bookshelfId}/${childId}/${photoId}.jpg`;
  if (!PHOTO_PATH.test(path)) throw new Error('This photo could not be saved. Try again.');
  const client = await getSupabaseClient();
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, bytes, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (uploadError) throw new Error('We couldn’t upload this photo. Try again.');
  const { data, error } = await client.rpc('set_child_profile_photo', {
    target_bookshelf_id: bookshelfId,
    target_photo_path: path,
  });
  const saved = photoRow(data);
  if (error || saved?.photo_path !== path) {
    await client.storage.from(BUCKET).remove([path]);
    throw new Error('We couldn’t save this photo. Try again.');
  }
  const previous = saved.previous_photo_path;
  if (typeof previous === 'string' && previous !== path) {
    await client.storage.from(BUCKET).remove([previous]);
  }
  return path;
}

export async function clearChildPhoto(bookshelfId: string): Promise<void> {
  const client = await getSupabaseClient();
  const { data, error } = await client.rpc('set_child_profile_photo', {
    target_bookshelf_id: bookshelfId,
    target_photo_path: null,
  });
  if (error) throw new Error('We couldn’t remove this photo. Try again.');
  const previous = photoRow(data)?.previous_photo_path;
  if (typeof previous === 'string') {
    await client.storage.from(BUCKET).remove([previous]);
  }
}
