const assert = require('node:assert');
const { assertProductionBuildAllowed: g, isInternalPreview } = require('./production-build-gate.cjs');
const closed = {
  build: {
    development: { distribution: 'internal' },
    preview: { distribution: 'internal' },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
  },
};
const open = {
  build: {
    development: { distribution: 'internal' },
    preview: { distribution: 'internal' },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'open' } },
  },
};

assert.throws(() => g({ EAS_BUILD_PROFILE: 'production' }, closed), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'closed' }, closed), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'open' }, closed), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'custom' }, closed), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'preview', EAS_BUILD_DISTRIBUTION: 'store' }, closed), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', EAS_BUILD_DISTRIBUTION: 'store' }, closed), /hosted gate/);
g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'closed' }, open);
g({ EAS_BUILD_PROFILE: 'production' }, open);
g({ EAS_BUILD_PROFILE: 'preview' }, closed);
g({ EAS_BUILD_PROFILE: 'development' }, closed);
g({}, closed);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'preview' }, closed), true);
for (const env of [
  {},
  { EAS_BUILD_PROFILE: 'production' },
  { EAS_BUILD_PROFILE: 'preview', EAS_BUILD_DISTRIBUTION: 'store' },
  { EAS_BUILD_PROFILE: 'custom', EXPO_PUBLIC_APP_ENV: 'preview' },
]) assert.equal(isInternalPreview(env, closed), false);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'preview' }, { build: {} }), false);
g({ EAS_BUILD_PROFILE: 'preview', EXPO_PUBLIC_STORY_REPOSITORY: 'supabase' }, closed);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_STORY_REPOSITORY: 'supabase', EXPO_PUBLIC_MUX_UPLOAD: 'on' }, closed), /hosted gate/);
// The real checked-in profile must stay closed throughout this preview work.
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'open' }), /hosted gate/);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_APP_ENV: 'preview' }), false);
console.log('Production build gate passed');
