export const SECURE_STORE_VALUE_LIMIT_BYTES = 2048;
const CHUNK_COUNT_SUFFIX = '.n';

export type SecureStoreLike = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export type SessionStorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** SecureStore keys may contain only ASCII letters, digits, dot, dash and underscore. */
export function sanitizeSecureStoreKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_') || '_';
}

function characterByteLength(character: string): number {
  const codePoint = character.codePointAt(0) ?? 0;
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

function utf8ByteLength(value: string): number {
  let size = 0;
  for (const character of value) size += characterByteLength(character);
  return size;
}

function splitByUtf8Bytes(value: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const character of value) {
    const size = characterByteLength(character);
    if (current && currentBytes + size > maxBytes) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += character;
    currentBytes += size;
  }
  if (current || chunks.length === 0) chunks.push(current);
  return chunks;
}

function parseChunkCount(value: string | null): number | undefined {
  if (value === null || !/^[1-9]\d*$/.test(value)) return undefined;
  const count = Number(value);
  return Number.isSafeInteger(count) ? count : undefined;
}

export function createSecureStoreAdapter(secureStore: SecureStoreLike): SessionStorageLike {
  return {
    async getItem(key) {
      const safeKey = sanitizeSecureStoreKey(key);
      const countValue = await secureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`);
      if (countValue !== null) {
        const count = parseChunkCount(countValue);
        if (!count) return null;
        const chunks = await Promise.all(
          Array.from({ length: count }, (_, index) => secureStore.getItemAsync(`${safeKey}.${index}`)),
        );
        if (chunks.some((chunk) => chunk === null)) return null;
        return (chunks as string[]).join('');
      }
      return secureStore.getItemAsync(safeKey);
    },

    async setItem(key, value) {
      const safeKey = sanitizeSecureStoreKey(key);
      const countKey = `${safeKey}${CHUNK_COUNT_SUFFIX}`;
      const previousCount = parseChunkCount(await secureStore.getItemAsync(countKey)) ?? 0;
      const size = utf8ByteLength(value);

      if (size <= SECURE_STORE_VALUE_LIMIT_BYTES) {
        // The direct value is committed before its chunk marker is removed, so
        // an interrupted write continues to read the previous valid session.
        await secureStore.setItemAsync(safeKey, value);
        await secureStore.deleteItemAsync(countKey);
        await Promise.all(Array.from({ length: previousCount }, (_, index) =>
          secureStore.deleteItemAsync(`${safeKey}.${index}`)));
        return;
      }

      console.warn('SecureStore session value exceeds 2048 bytes; storing it in chunks.');
      const chunks = splitByUtf8Bytes(value, SECURE_STORE_VALUE_LIMIT_BYTES);
      await Promise.all(chunks.map((chunk, index) =>
        secureStore.setItemAsync(`${safeKey}.${index}`, chunk)));
      await secureStore.setItemAsync(countKey, String(chunks.length));
      await secureStore.deleteItemAsync(safeKey);
      await Promise.all(Array.from({ length: Math.max(0, previousCount - chunks.length) }, (_, index) =>
        secureStore.deleteItemAsync(`${safeKey}.${chunks.length + index}`)));
    },

    async removeItem(key) {
      const safeKey = sanitizeSecureStoreKey(key);
      const count = parseChunkCount(await secureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`)) ?? 0;
      await Promise.all([
        secureStore.deleteItemAsync(safeKey),
        secureStore.deleteItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`),
        ...Array.from({ length: count }, (_, index) =>
          secureStore.deleteItemAsync(`${safeKey}.${index}`)),
      ]);
    },
  };
}
