import assert from 'node:assert/strict';
import { loadTsModule } from './ts-test-loader.mjs';

let clientGetCalls = 0;
let testClient;
let testResult;
let testRpcResult;

const { supabaseStoryRepository } = loadTsModule('@/data/supabase-story-repository', {
  stubs: {
    '@/data/supabase-client': {
      async getSupabaseClient() { clientGetCalls++; return testClient; },
    },
    '@/data/supabase-story-mappers': {
      mapBookshelfRecord: (row) => row,
      mapStoryLinkRecord: (row) => row,
      mapStoryRecord: (row) => row,
    },
    '@/data/hosted-preview': { assertHostedSampleModule() {}, assertHostedMediaSource() {} },
    '@/data/mux-upload': {
      muxUploader: { async createUpload() { throw new Error('unexpected Mux request'); } },
    },
  },
});

const reader = { id: '20000000-0000-4000-8000-000000000002', role: 'reader' };
const parent = { id: '20000000-0000-4000-8000-000000000001', role: 'parent' };
const storyId = '20000000-0000-4000-8000-000000000020';
const calls = [];
const rpcCalls = [];
testClient = {
  functions: { async invoke(name, options) {
    calls.push({ name, options });
    return testResult;
  } },
  async rpc(name, options) {
    rpcCalls.push({ name, options });
    return testRpcResult;
  },
};

testResult = { data: { status: 'scheduled', purgeAfter: '2026-11-01T12:00:00.000Z' }, error: null };
await supabaseStoryRepository.deleteStory(storyId, reader);
assert.deepEqual(calls[0], { name: 'story-cleanup', options: { body: { action: 'delete', storyId } } });
testResult = { data: { status: 'in_progress', purgeAfter: '2026-11-01T12:00:00.000Z' }, error: null };
await supabaseStoryRepository.deleteStory(storyId, reader);
assert.equal(calls.length, 2, 'pending tombstones count as successful requests');

await assert.rejects(supabaseStoryRepository.deleteStory(storyId), {
  message: 'Story unavailable',
});
testRpcResult = { data: null, error: null };
const bookshelfId = '20000000-0000-4000-8000-000000000010';
await supabaseStoryRepository.deleteStory(storyId, parent, bookshelfId);
assert.deepEqual(rpcCalls.at(-1), { name: 'unlink_story_from_bookshelf', options: {
  target_story_id: storyId, target_bookshelf_id: bookshelfId,
} });
testResult = { data: { status: 'scheduled', purgeAfter: '2026-12-01T12:00:00.000Z' }, error: null };
await supabaseStoryRepository.deleteStory(storyId, parent, bookshelfId, true);
assert.equal(calls.at(-1).name, 'story-cleanup', 'a Parent creator uses the whole-Story deletion route');
assert.deepEqual(calls.at(-1).options.body, { action: 'delete', storyId });
await supabaseStoryRepository.restoreStory(storyId, reader, bookshelfId);
assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_deletion', options: { target_story_id: storyId } });
await supabaseStoryRepository.restoreStory(storyId, parent, bookshelfId);
assert.deepEqual(rpcCalls.at(-1), { name: 'restore_story_bookshelf_link', options: {
  target_story_id: storyId, target_bookshelf_id: bookshelfId,
} });
testRpcResult = { data: [{ story_id: storyId, title: 'Juniper Test', requested_at: '2026-11-01T00:00:00.000Z', restore_until: '2026-12-01T00:00:00.000Z' }], error: null };
assert.deepEqual(await supabaseStoryRepository.listDeletedStories(parent), [{
  id: storyId, title: 'Juniper Test', requestedAt: '2026-11-01T00:00:00.000Z', restoreUntil: '2026-12-01T00:00:00.000Z',
}]);
testRpcResult = { data: null, error: { code: '42501' } };
await assert.rejects(supabaseStoryRepository.restoreDeletedStory(storyId, parent), {
  message: 'This Story was already restored, or is no longer available.',
});
const queriesBeforeInvalidId = clientGetCalls;
assert.equal(await supabaseStoryRepository.getStory('not-a-uuid', reader), undefined);
assert.equal(clientGetCalls, queriesBeforeInvalidId, 'malformed Story ids are rejected before any client query');
const { remoteStorySnapshot } = loadTsModule('@/data/remote-story-snapshot');
const routedDeletes = [];
const snapshot = remoteStorySnapshot(parent.id, [{ id: bookshelfId, viewerRole: 'parent', name: 'Juniper Test’s Bookshelf' }],
  new Map([[bookshelfId, [
    { id: storyId, readerId: parent.id },
    { id: '20000000-0000-4000-8000-000000000021', readerId: reader.id },
  ]]]), {
    async updateStoryTitle() {}, async updateStoryNote() {},
    async deleteStory(...args) { routedDeletes.push(args); },
    async restoreStory() {}, async listDeletedStories() { return []; }, async restoreDeletedStory() {},
  });
await snapshot.deleteStory(storyId, parent, bookshelfId);
await snapshot.deleteStory('20000000-0000-4000-8000-000000000021', parent, bookshelfId);
assert.deepEqual(routedDeletes[0], [storyId, parent, bookshelfId, true],
  'the hosted snapshot routes a Parent creator to whole-Story delete');
assert.deepEqual(routedDeletes[1], ['20000000-0000-4000-8000-000000000021', parent, bookshelfId],
  'the hosted snapshot leaves a non-creator Parent on unlink');
testResult = { data: null, error: new Error('Synthetic provider detail') };
await assert.rejects(supabaseStoryRepository.deleteStory(storyId, reader), {
  message: 'Could not delete this Story. Please try again.',
});
testResult = { data: { status: 'unknown' }, error: null };
await assert.rejects(supabaseStoryRepository.deleteStory(storyId, reader), {
  message: 'Could not delete this Story. Please try again.',
});
console.log('Story cloud deletion role checks, invocation, pending success, and friendly errors passed.');
