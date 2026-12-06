import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { stripJpegMetadata } from '@/lib/image-metadata';

const MAX_EDGE = 512;

function decodeBase64(value: string): Uint8Array {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Pick a library photo, resize it on device, and strip EXIF/GPS before upload. */
export async function preparePickedChildPhoto(): Promise<Uint8Array | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library access is needed to choose a Child photo.');
  }
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (picked.canceled || !picked.assets[0]?.uri) return null;
  const saved = await manipulateAsync(picked.assets[0].uri, [{ resize: { width: MAX_EDGE } }], {
    compress: 0.82,
    format: SaveFormat.JPEG,
    base64: true,
  });
  if (!saved.base64) throw new Error('This photo could not be prepared. Try another one.');
  const stripped = stripJpegMetadata(decodeBase64(saved.base64));
  if (stripped.length < 4 || stripped[0] !== 0xff || stripped[1] !== 0xd8) {
    throw new Error('This photo could not be prepared. Try another one.');
  }
  return stripped;
}
