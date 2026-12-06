/** Remove camera metadata from image bytes before they leave the device. */

const JPEG_SOI = 0xffd8;
const JPEG_SOS = 0xffda;
const JPEG_EOI = 0xffd9;

function readUint16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function concat(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

/** True when a JPEG still carries an EXIF APP1 segment. */
export function jpegHasExif(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || readUint16(bytes, 0) !== JPEG_SOI) return false;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return false;
    const marker = readUint16(bytes, offset);
    if (marker === JPEG_SOS || marker === JPEG_EOI) return false;
    const size = readUint16(bytes, offset + 2);
    if (size < 2 || offset + 2 + size > bytes.length) return false;
    if (marker === 0xffe1) {
      const header = bytes.subarray(offset + 4, offset + 10);
      const label = String.fromCharCode(...header);
      if (label.startsWith('Exif\0')) return true;
    }
    offset += 2 + size;
  }
  return false;
}

/**
 * Drop EXIF/APP1 and comment segments from a JPEG. Other markers, including the
 * compressed image, stay intact. Non-JPEG bytes are returned unchanged.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || readUint16(bytes, 0) !== JPEG_SOI) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      parts.push(bytes.subarray(offset));
      break;
    }
    if (bytes[offset + 1] === 0xff) {
      offset += 1;
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const marker = readUint16(bytes, offset);
    if (marker === JPEG_SOS || marker === JPEG_EOI) {
      parts.push(bytes.subarray(offset));
      break;
    }
    if (offset + 4 > bytes.length) return bytes;
    const size = readUint16(bytes, offset + 2);
    if (size < 2 || offset + 2 + size > bytes.length) return bytes;
    const drop = marker === 0xffe1 || marker === 0xfffe;
    if (!drop) parts.push(bytes.subarray(offset, offset + 2 + size));
    offset += 2 + size;
  }
  return concat(parts);
}

/** Remove text and EXIF chunks from a PNG. Other chunks stay intact. */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8 || signature.some((value, index) => bytes[index] !== value)) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  const dropped = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);
  while (offset + 12 <= bytes.length) {
    const length = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) return bytes;
    if (!dropped.has(type)) parts.push(bytes.subarray(offset, chunkEnd));
    offset = chunkEnd;
    if (type === 'IEND') break;
  }
  return concat(parts);
}

export function stripImageMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return stripJpegMetadata(bytes);
  if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80) return stripPngMetadata(bytes);
  return bytes;
}

/**
 * JPEG bytes ready to leave the device. EXIF and GPS live in APP1 and are
 * removed here, on the client, before upload. The server stores these bytes
 * as-is and does not see the original file.
 */
export function preparedChildPhotoBytes(bytes: Uint8Array): Uint8Array {
  const stripped = stripJpegMetadata(bytes);
  if (stripped.length < 4 || stripped[0] !== 0xff || stripped[1] !== 0xd8 || jpegHasExif(stripped)) {
    throw new Error('This photo could not be prepared. Try another one.');
  }
  return stripped;
}
