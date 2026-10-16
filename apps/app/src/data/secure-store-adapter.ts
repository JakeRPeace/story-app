export const SECURE_STORE_VALUE_LIMIT_BYTES = 2048;
const CHUNK_COUNT_SUFFIX = '.n';
const CHUNK_GENERATIONS_SUFFIX = '.g';

export type SecureStoreLike = {
  AFTER_FIRST_UNLOCK?: number;
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: { keychainAccessible?: number }): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export type SessionStorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type ChunkPointer = { generation: string; count: number; legacy: boolean };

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

function parsePointer(value: string | null): ChunkPointer | undefined {
  if (value === null) return undefined;
  const legacyCount = parseChunkCount(value);
  if (legacyCount) return { generation: 'legacy', count: legacyCount, legacy: true };
  const match = /^g:([A-Za-z0-9_-]+):([1-9]\d*)$/.exec(value);
  const count = match ? parseChunkCount(match[2]) : undefined;
  return match && count ? { generation: match[1], count, legacy: false } : undefined;
}

function parseGenerations(value: string | null): string[] {
  if (value === null) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((generation): generation is string =>
      typeof generation === 'string' && (generation === 'legacy' || /^[A-Za-z0-9_-]+$/.test(generation))))];
  } catch {
    return [];
  }
}

let generationSequence = 0;
function nextGeneration(): string {
  generationSequence += 1;
  return `g${Date.now().toString(36)}${generationSequence.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

async function deleteGenerationChunks(secureStore: SecureStoreLike, safeKey: string, generation: string): Promise<void> {
  let index = 0;
  while (await secureStore.getItemAsync(generationChunkKey(safeKey, generation, index)) !== null) {
    await secureStore.deleteItemAsync(generationChunkKey(safeKey, generation, index));
    index += 1;
  }
}

function generationChunkKey(safeKey: string, generation: string, index: number): string {
  return generation === 'legacy'
    ? `${safeKey}.${index}`
    : `${safeKey}.g.${generation}.${index}`;
}

export function createSecureStoreAdapter(secureStore: SecureStoreLike): SessionStorageLike {
  const writeOptions = secureStore.AFTER_FIRST_UNLOCK === undefined
    ? undefined
    : { keychainAccessible: secureStore.AFTER_FIRST_UNLOCK };
  let operationQueue: Promise<unknown> = Promise.resolve();

  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = operationQueue.then(operation);
    operationQueue = result.catch(() => {});
    return result;
  }

  async function writeValue(key: string, value: string): Promise<void> {
    await secureStore.setItemAsync(key, value, writeOptions);
  }

  return {
    async getItem(key) {
      const safeKey = sanitizeSecureStoreKey(key);
      const pointerValue = await secureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`);
      if (pointerValue !== null) {
        const pointer = parsePointer(pointerValue);
        if (!pointer) return null;
        const chunks = await Promise.all(
          Array.from({ length: pointer.count }, (_, index) =>
            secureStore.getItemAsync(generationChunkKey(safeKey, pointer.generation, index))),
        );
        if (chunks.some((chunk) => chunk === null)) return null;
        return (chunks as string[]).join('');
      }
      return secureStore.getItemAsync(safeKey);
    },

    setItem(key, value) {
      return serialize(async () => {
        const safeKey = sanitizeSecureStoreKey(key);
        const countKey = `${safeKey}${CHUNK_COUNT_SUFFIX}`;
        const generationsKey = `${safeKey}${CHUNK_GENERATIONS_SUFFIX}`;
        const pointerValue = await secureStore.getItemAsync(countKey);
        const currentPointer = parsePointer(pointerValue);
        const knownGenerations = parseGenerations(await secureStore.getItemAsync(generationsKey));
        if (currentPointer && !knownGenerations.includes(currentPointer.generation)) {
          knownGenerations.push(currentPointer.generation);
        }

        const size = utf8ByteLength(value);
        if (size <= SECURE_STORE_VALUE_LIMIT_BYTES) {
          // The direct value is durable before the pointer is removed. Until
          // that final metadata write, reads still see the previous value.
          await writeValue(safeKey, value);
          await secureStore.deleteItemAsync(countKey);
          for (const generation of knownGenerations) {
            await deleteGenerationChunks(secureStore, safeKey, generation);
          }
          await secureStore.deleteItemAsync(generationsKey);
          return;
        }

        console.warn('SecureStore session value exceeds 2048 bytes; storing it in chunks.');
        const chunks = splitByUtf8Bytes(value, SECURE_STORE_VALUE_LIMIT_BYTES);
        const generation = nextGeneration();
        const nextGenerations = [...new Set([...knownGenerations, generation])];
        // Keep an inventory so removeItem can erase interrupted and previous
        // generations even when the active count/pointer is damaged.
        await writeValue(generationsKey, JSON.stringify(nextGenerations));
        await Promise.all(chunks.map((chunk, index) =>
          writeValue(generationChunkKey(safeKey, generation, index), chunk)));

        // This is the commit point. Readers keep using the old generation
        // until every chunk in the new one has been written.
        await writeValue(countKey, `g:${generation}:${chunks.length}`);
        await secureStore.deleteItemAsync(safeKey);

        for (const oldGeneration of knownGenerations) {
          await deleteGenerationChunks(secureStore, safeKey, oldGeneration);
        }
        await writeValue(generationsKey, JSON.stringify([generation]));
      });
    },

    removeItem(key) {
      return serialize(async () => {
        const safeKey = sanitizeSecureStoreKey(key);
        const countKey = `${safeKey}${CHUNK_COUNT_SUFFIX}`;
        const generationsKey = `${safeKey}${CHUNK_GENERATIONS_SUFFIX}`;
        const pointerValue = await secureStore.getItemAsync(countKey);
        const pointer = parsePointer(pointerValue);
        const registryValue = await secureStore.getItemAsync(generationsKey);
        const knownGenerations = parseGenerations(registryValue);
        if (pointer && !knownGenerations.includes(pointer.generation)) knownGenerations.push(pointer.generation);
        // A missing/corrupt registry can still be paired with legacy chunk
        // names. Sequential deletion stops at the first missing index.
        if (!knownGenerations.length) knownGenerations.push('legacy');

        await secureStore.deleteItemAsync(safeKey);
        await secureStore.deleteItemAsync(countKey);
        for (const generation of knownGenerations) {
          await deleteGenerationChunks(secureStore, safeKey, generation);
        }
        await secureStore.deleteItemAsync(generationsKey);
      });
    },
  };
}
