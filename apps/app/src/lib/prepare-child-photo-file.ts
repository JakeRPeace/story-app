import { stripJpegMetadata } from '@/lib/image-metadata';

const MAX_EDGE = 512;

/** Resize a browser-selected image and return JPEG bytes without EXIF/GPS. */
export async function prepareChildPhotoFile(file: Blob): Promise<Uint8Array> {
  if (!file || file.size === 0) throw new Error('This photo could not be prepared. Try another one.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This photo could not be prepared. Try another one.');
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This photo could not be prepared. Try another one.');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('This photo could not be prepared. Try another one.');
  const stripped = stripJpegMetadata(new Uint8Array(await blob.arrayBuffer()));
  if (stripped.length < 4 || stripped[0] !== 0xff || stripped[1] !== 0xd8) {
    throw new Error('This photo could not be prepared. Try another one.');
  }
  return stripped;
}
