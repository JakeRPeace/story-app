/** Incremental SHA-256 (FIPS 180-4); input stays bounded to one IO chunk. */
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]);
const rotate = (x: number, n: number) => (x >>> n) | (x << (32 - n));
export const MEDIA_HASH_CHUNK_BYTES = 64 * 1024;
export const validSha256 = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export class MediaSha256 {
  private state = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  private block = new Uint8Array(64);
  private words = new Uint32Array(64);
  private used = 0;
  private length = 0;
  update(bytes: Uint8Array): void {
    this.length += bytes.length;
    let offset = 0;
    while (offset < bytes.length) {
      const count = Math.min(64 - this.used, bytes.length - offset);
      this.block.set(bytes.subarray(offset, offset + count), this.used);
      offset += count; this.used += count;
      if (this.used === 64) { this.compress(); this.used = 0; }
    }
  }
  private compress(): void {
    const w = this.words, b = this.block;
    for (let i = 0; i < 16; i++) w[i] = (b[i*4] << 24) | (b[i*4+1] << 16) | (b[i*4+2] << 8) | b[i*4+3];
    for (let i = 16; i < 64; i++) {
      const x = w[i-15], y = w[i-2];
      w[i] = w[i-16] + (rotate(x,7)^rotate(x,18)^(x>>>3)) + w[i-7] + (rotate(y,17)^rotate(y,19)^(y>>>10));
    }
    let [a,b0,c,d,e,f,g,h] = this.state;
    for (let i = 0; i < 64; i++) {
      const t1 = h + (rotate(e,6)^rotate(e,11)^rotate(e,25)) + ((e&f)^(~e&g)) + K[i] + w[i];
      const t2 = (rotate(a,2)^rotate(a,13)^rotate(a,22)) + ((a&b0)^(a&c)^(b0&c));
      h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b0; b0=a; a=(t1+t2)>>>0;
    }
    const next = [a,b0,c,d,e,f,g,h];
    for (let i=0;i<8;i++) this.state[i] += next[i];
  }
  digest(): string {
    const bits = this.length * 8;
    this.update(new Uint8Array([0x80]));
    while (this.used !== 56) this.update(new Uint8Array([0]));
    const tail = new Uint8Array(8), view = new DataView(tail.buffer);
    view.setUint32(0, Math.floor(bits / 0x100000000)); view.setUint32(4, bits >>> 0);
    this.update(tail);
    return Array.from(this.state, word => word.toString(16).padStart(8, '0')).join('');
  }
}

/** SDK 58 FileHandle.readBytes is async; readBytesSync keeps the sync hasher. */
export type MediaReadHandle = {
  readBytes(length: number): Uint8Array | Promise<Uint8Array>;
  readBytesSync?(length: number): Uint8Array;
  close(): void;
};

function readBytesSync(handle: MediaReadHandle, length: number): Uint8Array {
  if (handle.readBytesSync) return handle.readBytesSync(length);
  const bytes = handle.readBytes(length);
  if (bytes instanceof Promise) throw new Error('Sync media hash requires readBytesSync');
  return bytes;
}

export function hashMedia(open: () => MediaReadHandle, size: number): string {
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid media size');
  const handle = open(), hash = new MediaSha256();
  try {
    let remaining = size;
    while (remaining > 0) {
      const bytes = readBytesSync(handle, Math.min(remaining, MEDIA_HASH_CHUNK_BYTES));
      if (!bytes.length || bytes.length > remaining || bytes.length > MEDIA_HASH_CHUNK_BYTES) throw new Error('Incomplete media read');
      hash.update(bytes); remaining -= bytes.length;
    }
    if (readBytesSync(handle, 1).length) throw new Error('Media changed during verification');
    return hash.digest();
  } finally { handle.close(); }
}

/** Hash media without monopolizing the React Native JS thread. Reads remain
 * bounded and each chunk yields so rendering and timers can make progress. */
export async function hashMediaAsync(open: () => MediaReadHandle, size: number): Promise<string> {
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid media size');
  const handle = open(), hash = new MediaSha256();
  try {
    let remaining = size;
    while (remaining > 0) {
      const bytes = await handle.readBytes(Math.min(remaining, MEDIA_HASH_CHUNK_BYTES));
      if (!bytes.length || bytes.length > remaining || bytes.length > MEDIA_HASH_CHUNK_BYTES) throw new Error('Incomplete media read');
      hash.update(bytes); remaining -= bytes.length;
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if ((await handle.readBytes(1)).length) throw new Error('Media changed during verification');
    return hash.digest();
  } finally { handle.close(); }
}
