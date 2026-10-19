import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';
import { Disk, boot, json, now, record, normalize } from './storage-test-harness.mjs';
const code = ts.transpileModule(await readFile(new URL('../src/data/media-sha256.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {};
new Script(`(function(exports) { ${code} })`).runInContext(createContext({ setTimeout }))(exports);
const { MediaSha256, hashMedia, hashMediaAsync, MEDIA_HASH_CHUNK_BYTES } = exports;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
for (const size of [0,1,3,55,56,63,64,65,127,128,65535,65536,65537,1000000]) {
  const bytes = Buffer.alloc(size); for (let i=0;i<size;i++) bytes[i]=(i*73+19)%256;
  const hash = new MediaSha256();
  for (let i=0;i<size;i+=37) hash.update(bytes.subarray(i,i+37));
  assert.equal(hash.digest(), digest(bytes), `SHA-256 oracle ${size}`);
}
if (process.env.STORY_TEST_LARGE_HASH === '1') {
  const hash = new MediaSha256(), oracle = createHash('sha256'), chunk = Buffer.alloc(MEDIA_HASH_CHUNK_BYTES, 0xa5);
  for (let i=0;i<65537;i++) { hash.update(chunk); oracle.update(chunk); }
  assert.equal(hash.digest(), oracle.digest('hex'));
}
let closed=false, offset=0, maxRead=0;
const bytes=Buffer.alloc(MEDIA_HASH_CHUNK_BYTES*3+71,0x37);
assert.equal(hashMedia(() => ({ readBytes(n) { maxRead=Math.max(maxRead,n); const part=bytes.subarray(offset,offset+Math.min(n,997));offset+=part.length;return part; },close(){closed=true;} }),bytes.length),digest(bytes));
assert.equal(maxRead,MEDIA_HASH_CHUNK_BYTES);assert.equal(closed,true);
{
  const large = Buffer.alloc(MEDIA_HASH_CHUNK_BYTES * 64, 0x49); let yielded = false, offset = 0, largest = 0;
  setTimeout(() => { yielded = true; }, 0);
  const actual = await hashMediaAsync(() => ({ readBytes(n) { largest=Math.max(largest,n);const part=large.subarray(offset,offset+n);offset+=part.length;return part; },close(){} }), large.length);
  assert.equal(actual,digest(large));assert.ok(yielded,'a timer must advance during representative-size verification');assert.ok(largest<=MEDIA_HASH_CHUNK_BYTES);
}
for (const readBytes of [()=>new Uint8Array(),n=>new Uint8Array(n+1),()=>{throw new Error('IO');}]) {
  closed=false;assert.throws(()=>hashMedia(()=>({readBytes,close(){closed=true;}}),bytes.length));assert.equal(closed,true);
}
const manifest='document/stories/manifest.json';
const main=record('integrity','native',{state:'draft',title:'SYNTHETIC',note:'SYNTHETIC'});
const first=main.media.relativePath,second='stories/local-integrity-second.mp4',extra='stories/local-unaccounted-take.mp4';
function setup(story=main,extras=[]) {
  const disk=new Disk('native',[[manifest,json([story])],[`document/${first}`,'synthetic-one'],[`document/${second}`,'synthetic-two'],[`document/${extra}`,'unaccounted'],...extras]);
  return {disk,...boot(disk)};
}
for (const version of [1,2,3]) {
  const {disk,store,core}=setup();
  const unknown={id:'future',custom:true};disk.data.set(manifest,JSON.stringify({version,stories:[main,unknown]}));
  const before=disk.data.get(manifest), loaded=await core.loadManifest(store);
  assert.equal(disk.data.get(manifest),before);assert.deepEqual(normalize(loaded.records),[main,unknown]);
  assert.equal(disk.data.get(`document/${first}.sha256`),digest('synthetic-one'));
  await core.persistManifest(store,loaded.records);
  const saved=JSON.parse(disk.data.get(manifest));assert.equal(saved.stories[0].mediaChecksums[first],digest('synthetic-one'));assert.equal(saved.stories[0].readerId,main.readerId);assert.deepEqual(saved.stories[1],unknown);
}
{
  // Enrollment failure keeps legacy records visible and marks storage for check.
  const {disk,store,core}=setup();
  disk.rewrite.set(`document/${first}.sha256.tmp`, 'torn');
  const loaded=await core.loadManifest(store);
  assert.equal(loaded.records[0].id,main.id);assert.equal(loaded.needsCheck,true);
  assert.ok(disk.data.has(`document/${first}`));
}
{
  // A staged historical digest remains authoritative after interrupted enrollment.
  const {disk,store,core}=setup();disk.data.set(`document/${first}`,'CORRUPT');disk.data.set(`document/${first}.sha256.tmp`,digest('synthetic-one'));
  await core.loadManifest(store);assert.equal(store.resolveClipUri(first),undefined);assert.ok(disk.data.has(`document/${first}.integrity-failed`));
}
for (const malformed of [null, 'invalid', [], {[first]:'invalid'}]) {
  const {disk,store,core}=setup({...main,mediaChecksums:malformed});
  await core.loadManifest(store);assert.equal(store.resolveClipUri(first),undefined);assert.ok(disk.data.has(`document/${first}`));
}
{
  const {disk,store,core}=setup();await core.persistManifest(store,[main]);
  // Same-store mutation plus loss of the sidecar invalidates the cached seal.
  disk.data.set(`document/${first}`,'CORRUPT');disk.data.delete(`document/${first}.sha256`);
  assert.equal(store.resolveClipUri(first),undefined);
}
{
  const {disk,store,core}=setup();await core.persistManifest(store,[main]);
  disk.data.set(`document/${first}`,'CORRUPT');
  const protectedList='document/stories/protected-clips.json';
  disk.data.set(protectedList,'{unreadable-protection');
  const world=boot(disk),loaded=await world.core.loadManifest(world.store);
  await world.core.recoverMissingMedia(world.store,loaded.records,[],now);
  assert.ok([...disk.data].some(([path,text])=>path.startsWith(protectedList)&&text==='{unreadable-protection'));
  assert.equal(world.store.needsCheck(),true);
  assert.ok(disk.data.has(`document/${first}`));assert.ok(disk.data.has(`document/${extra}`));
}
for (const corruption of ['same-size','truncate','empty','checksum','missing-checksum','read-error']) {
  const {disk,store,core}=setup();await core.persistManifest(store,[main]);
  if (['same-size','missing-checksum'].includes(corruption)) disk.data.set(`document/${first}`,'synthetic-ONE');
  if (corruption==='empty') disk.data.set(`document/${first}`,'');
  if (corruption==='truncate') disk.data.set(`document/${first}`,'short');
  if (corruption==='checksum') disk.data.set(`document/${first}.sha256`,'{torn');
  if (corruption==='missing-checksum') disk.data.delete(`document/${first}.sha256`);
  if (corruption==='read-error') disk.faults.add(`document/${first}`);
  const world=boot(disk),loaded=await world.core.loadManifest(world.store);
  assert.equal(world.store.resolveClipUri(first),undefined,corruption);assert.equal(world.store.sweepDisabled(),true);
  const kept=await world.core.cleanupManifest(world.store,loaded.records,[],now+60*86400000);
  assert.equal(kept[0].recoveryIncomplete,true);assert.ok(disk.data.has(`document/${first}`));assert.ok(disk.data.has(`document/${extra}`));assert.equal(world.store.tombstones().includes(first),false);
}
{
  const segmented={...main,media:{kind:'segments',relativePaths:[first,second]}};
  const {disk,store,core}=setup(segmented);await core.persistManifest(store,[segmented]);disk.data.set(`document/${second}`,'CORRUPTION');
  const world=boot(disk),loaded=await world.core.loadManifest(world.store);
  const next=await world.core.recoverMissingMedia(world.store,loaded.records,[],now);
  assert.deepEqual(normalize(next[0].media),{kind:'segments',relativePaths:[first]});assert.equal(next[0].recoveryIncomplete,true);
  assert.equal(world.store.resolveClipUri(first),`document/${first}`);assert.equal(world.store.resolveClipUri(second),undefined);assert.ok(world.store.protectedClipPaths().includes(second));assert.ok(disk.data.has(`document/${second}`));
  const backup=world.core.backupWithoutStoryContent(disk.data.get(manifest));assert.ok(!backup.includes('SYNTHETIC'));assert.equal(JSON.parse(backup).stories[0].mediaChecksums[second],digest('synthetic-two'));
}
{
  const backupRecord={...main,mediaChecksums:{[first]:digest('original-synthetic')}};
  const {disk,store,core}=setup(main,[['document/stories/manifest.corrupt-123.json',json([backupRecord])]]);disk.data.set(manifest,json([]));
  await core.restoreFromNewestBackup(store,[],now,main.bookshelfId);assert.equal(store.resolveClipUri(first),undefined);assert.ok(disk.data.has(`document/${first}`));
}
{
  const {disk,store}=setup();disk.data.set(manifest,json([]));
  const take={draftId:main.id,readerId:main.readerId,bookshelfId:main.bookshelfId,cacheFileName:'synthetic.mov',durationMs:1000,createdAt:main.createdAt};disk.data.set('cache/Camera/synthetic.mov','synthetic-import');
  await store.writePendingTake(take);const path=await store.moveClipIn('cache/Camera/synthetic.mov',main.id);
  assert.equal(disk.data.get(`document/${path}.sha256`),digest('synthetic-import'));
  const promotion=disk.log.findIndex(e=>e.op==='rename'&&e.destination===`document/${path}`),sealed=disk.log.findIndex(e=>e.op==='rename'&&e.destination===`document/${path}.sha256`);
  assert.ok(sealed>=0&&sealed<promotion);assert.ok(store.readPendingTake());disk.data.set(`document/${path}`,'corrupt-import');await assert.rejects(store.moveClipIn('cache/Camera/synthetic.mov',main.id),/integrity/);assert.ok(disk.data.has(`document/${path}`));
}
{
  // A completed checksum stage is historical evidence, even before promotion.
  const {disk,store}=setup();disk.data.set(manifest,json([]));
  const path='stories/local-integrity-resume.mp4';
  const take={draftId:main.id,readerId:main.readerId,bookshelfId:main.bookshelfId,cacheFileName:'resumed.mov',importPath:path,durationMs:1000,createdAt:main.createdAt};
  disk.data.set(`document/${path}.tmp`,'corrupt-stage');
  disk.data.set(`document/${path}.sha256.tmp`,digest('original-stage'));
  await store.writePendingTake(take);
  assert.equal(store.resolveClipUri(`${path}.tmp`),undefined);
  await assert.rejects(store.moveClipIn('cache/Camera/resumed.mov',main.id),/checksum/);
  assert.equal(disk.data.get(`document/${path}.sha256.tmp`),digest('original-stage'));
  assert.equal(disk.data.get(`document/${path}.tmp`),'corrupt-stage');
}
{
  const {disk,store,core}=setup();await core.persistManifest(store,[main]);
  await store.appendTombstones([first]);store.deleteClip(first);
  assert.equal(disk.data.has(`document/${first}`),false);
  assert.equal(disk.data.has(`document/${first}.sha256`),false);
  assert.ok(disk.data.has(`document/${extra}`));
}
console.log('Media integrity passed: oracle, bounded reads, migration, corruption, partial recovery, backup digests, pending promotion.');
