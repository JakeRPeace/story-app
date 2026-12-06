import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

const {
  LIBRARY_REMOTE_TTL_MS,
  libraryRemoteAccessKey,
  libraryRemoteCacheKey,
  shouldRefetchLibraryRemote,
} = loadTsModule('@/data/library-remote-cache');

assert.equal(libraryRemoteAccessKey(undefined), '{}');
assert.equal(libraryRemoteAccessKey(null), '{}');
assert.equal(
  libraryRemoteAccessKey({ 'shelf-a': 'parent', 'shelf-b': 'reader' }),
  JSON.stringify({ 'shelf-a': 'parent', 'shelf-b': 'reader' }),
);

const accessKey = libraryRemoteAccessKey({ 'shelf-a': 'parent' });
const key = libraryRemoteCacheKey('user-a', accessKey);
assert.equal(key, libraryRemoteCacheKey('user-a', accessKey, undefined));
assert.notEqual(key, libraryRemoteCacheKey('user-a', accessKey, 'story-1'));
assert.notEqual(key, libraryRemoteCacheKey('user-b', accessKey));

const now = 1_000_000;
assert.equal(shouldRefetchLibraryRemote({ cacheKey: key, now }), true, 'miss refetches');
assert.equal(shouldRefetchLibraryRemote({
  cacheKey: key, cachedKey: key, fetchedAt: now - 1_000, now,
}), false, 'fresh same key skips');
assert.equal(shouldRefetchLibraryRemote({
  cacheKey: key, cachedKey: key, fetchedAt: now - LIBRARY_REMOTE_TTL_MS, now,
}), true, 'TTL boundary refetches');
assert.equal(shouldRefetchLibraryRemote({
  cacheKey: key, cachedKey: 'other', fetchedAt: now, now,
}), true, 'key change refetches');
assert.equal(shouldRefetchLibraryRemote({
  cacheKey: key, cachedKey: key, fetchedAt: now, now, force: true,
}), true, 'forced reload refetches');

console.info('Library remote cache helper tests passed');
