import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const { queryAutolinkingModulesFromProjectAsync } = expoRequire('expo-modules-autolinking/exports');
import { Script, createContext } from 'node:vm';
import ts from 'typescript';
const config = JSON.parse(await readFile(new URL('../modules/story-media-backup/expo-module.config.json', import.meta.url)));
assert.deepEqual(config.platforms, ['apple']);
assert.deepEqual(config.apple.modules, ['StoryMediaBackupModule']);
for (const platform of ['apple','android']) {
  const resolved=await queryAutolinkingModulesFromProjectAsync(process.cwd(), { platform });
  const module=resolved.find(item=>item.packageName==='story-media-backup');
  assert.equal(!!module, platform==='apple');
  if (module) { assert.equal(module.pods[0].podName,'StoryMediaBackup');assert.equal(module.modules[0].class,'StoryMediaBackupModule'); }
}
const source = await readFile(new URL('../src/data/story-backup-exclusion.ts', import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function seam(native) {
  const exports={};
  new Script(`(function(require,exports){${code}})`).runInContext(createContext({}))(()=>({requireOptionalNativeModule:name=>{assert.equal(name,'StoryMediaBackup');return native;}}),exports);
  return exports;
}
for (const native of [null,{apply(){throw new Error('OS failure');},status(){throw new Error('OS failure');}}]) {
  const api=seam(native);api.applyStoryBackupExclusion();assert.equal(api.storyBackupExclusionStatus().verified,false);assert.equal(api.storyBackupExclusionStatus().applied,false);
}
{
  let files=[];
  const api=seam({apply(){return files;},status(){return files;}});
  api.applyStoryBackupExclusion();assert.equal(api.storyBackupExclusionStatus().verified,false,'empty store is not evidence');
  files=[{file:'local-synthetic-a.mp4',excluded:true}];api.applyStoryBackupExclusion();assert.equal(api.storyBackupExclusionStatus().verified,true);
  files.push({file:'local-synthetic-b.mp4.tmp',excluded:false});assert.equal(api.storyBackupExclusionStatus().verified,false,'every saved file must read back true');
}
{
  const files=[{file:'story-removals.json',excluded:true},{file:'story-removals.json.tmp',excluded:true}];
  const api=seam({apply(){return files;},status(){return files;}});
  api.applyStoryRemovalBackupExclusion();
  assert.equal(api.storyBackupExclusionStatus().verified,true,'the removal marker and its atomic stage are excluded from device backup');
  files[0].excluded=false;
  api.applyStoryRemovalBackupExclusion();
  assert.equal(api.storyBackupExclusionStatus().verified,false,'marker exclusion must read back true');
}
// Source guardrails complement autolinking/seam tests; they are not Swift or OS execution.
const swift=await readFile(new URL('../modules/story-media-backup/ios/StoryMediaBackupModule.swift',import.meta.url),'utf8');
assert.ok(swift.includes('values.isExcludedFromBackup = true'));
assert.ok(swift.includes('Function("applySource")'));
assert.ok(swift.includes('appendingPathComponent("Camera"'));
assert.ok(swift.includes('candidate.resolvingSymlinksInPath()'));
assert.ok(swift.includes('url.resourceValues(forKeys: [.isExcludedFromBackupKey])'));
assert.ok(swift.includes('values.isSymbolicLink != true'));
assert.ok(swift.includes('appendingPathComponent("stories"'));
assert.ok(swift.includes('story-removals.json'));
assert.ok(swift.includes('private func removalMarkerFiles()'));
assert.ok(swift.includes('private func excludedFiles()'));
assert.ok(!swift.includes('root.setResourceValues'));
const storeSource=await readFile(new URL('../src/data/local-store.ts',import.meta.url),'utf8');
const moveStart=storeSource.indexOf('async moveClipIn('), sourceExclude=storeSource.indexOf('applyStoryBackupExclusion(sourceUri)',moveStart), sourceMove=storeSource.indexOf('await source.move(temporary)',moveStart);
assert.ok(moveStart>=0&&sourceExclude>moveStart&&sourceMove>sourceExclude,'Camera source is excluded before promotion into Documents');
const app=JSON.parse(await readFile(new URL('../app.json',import.meta.url)));
assert.equal(app.expo.android.allowBackup,false);
console.log('Story backup exclusion configuration, Apple-only autolinking and read-back seam passed; physical iPhone still required.');
