/** Freshness window for hosted Library snapshots between focus refetches. */
export const LIBRARY_REMOTE_TTL_MS = 45_000;
/** Bound retained full Library snapshots even when callers request many Stories. */
export const LIBRARY_REMOTE_MAX_ENTRIES = 3;

/** Evict the oldest snapshots until the in-memory cache is within its budget. */
export function trimLibraryRemoteCache<T>(cache: Map<string, T>, maxEntries = LIBRARY_REMOTE_MAX_ENTRIES): void {
  while (cache.size > Math.max(0, maxEntries)) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) return;
    cache.delete(oldest);
  }
}

/** Stable access key from contextual Bookshelf memberships (not a collapsed global role). */
export function libraryRemoteAccessKey(
  bookshelfRoles: Record<string, string> | undefined | null,
): string {
  return JSON.stringify(bookshelfRoles ?? {});
}

/** Cache key for one viewer’s hosted Library snapshot (optional Story enrichment). */
export function libraryRemoteCacheKey(
  viewerId: string,
  accessKey: string,
  storyId?: string,
): string {
  return JSON.stringify([viewerId, accessKey, storyId ?? null]);
}

/** True when focus should hit the network (miss, identity change, TTL expiry, or forced reload). */
export function shouldRefetchLibraryRemote(input: {
  cacheKey: string;
  cachedKey?: string | null;
  fetchedAt?: number | null;
  now: number;
  ttlMs?: number;
  force?: boolean;
}): boolean {
  if (input.force) return true;
  if (!input.cachedKey || input.cachedKey !== input.cacheKey) return true;
  if (input.fetchedAt == null) return true;
  return input.now - input.fetchedAt >= (input.ttlMs ?? LIBRARY_REMOTE_TTL_MS);
}

/** Retain the previous failure while a retry is pending, until its result arrives. */
export function libraryLoadError(localError: boolean, currentError?: boolean, previousError?: boolean): boolean {
  return localError || (currentError ?? previousError ?? false);
}
