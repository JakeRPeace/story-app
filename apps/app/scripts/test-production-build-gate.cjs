const assert = require('node:assert');
const { assertProductionBuildAllowed: g, isInternalPreview, isTestFlightPreview, isProductionHostedOpen } = require('./production-build-gate.cjs');
const closed = {
  build: {
    development: { distribution: 'internal' },
    preview: { distribution: 'internal' },
    testflight: {
      distribution: 'store',
      environment: 'preview',
      env: { EXPO_PUBLIC_MUX_UPLOAD: 'off' },
    },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
  },
};
const open = {
  build: {
    development: { distribution: 'internal' },
    preview: { distribution: 'internal' },
    testflight: {
      distribution: 'store',
      environment: 'preview',
      env: { EXPO_PUBLIC_MUX_UPLOAD: 'off' },
    },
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
g({ EAS_BUILD_PROFILE: 'testflight' }, closed);
g({}, closed);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'preview' }, closed), true);
assert.equal(isTestFlightPreview({ EAS_BUILD_PROFILE: 'testflight' }, closed), true);
assert.equal(isTestFlightPreview({ EAS_BUILD_PROFILE: 'testflight' }), true);
g({ EAS_BUILD_PROFILE: 'testflight' });
for (const env of [
  {},
  { EAS_BUILD_PROFILE: 'production' },
  { EAS_BUILD_PROFILE: 'preview', EAS_BUILD_DISTRIBUTION: 'store' },
  { EAS_BUILD_PROFILE: 'custom', EXPO_PUBLIC_APP_ENV: 'preview' },
]) assert.equal(isInternalPreview(env, closed), false);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'preview' }, { build: {} }), false);
assert.equal(isTestFlightPreview({ EAS_BUILD_PROFILE: 'testflight' }, { build: {} }), false);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'testflight' }, {
    build: {
      testflight: { distribution: 'store', environment: 'production', env: { EXPO_PUBLIC_MUX_UPLOAD: 'off' } },
      production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
    },
  }),
  /hosted gate/,
);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'testflight' }, {
    build: {
      testflight: { distribution: 'store', environment: 'preview', env: { EXPO_PUBLIC_MUX_UPLOAD: 'on' } },
      production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
    },
  }),
  /hosted gate/,
);
g({ EAS_BUILD_PROFILE: 'preview', EXPO_PUBLIC_STORY_REPOSITORY: 'supabase' }, closed);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_STORY_REPOSITORY: 'supabase', EXPO_PUBLIC_MUX_UPLOAD: 'on' }, closed), /hosted gate/);
// The real checked-in profile must stay closed throughout this preview work.
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'open' }), /hosted gate/);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_APP_ENV: 'preview' }), false);
assert.equal(isTestFlightPreview({ EAS_BUILD_PROFILE: 'production' }), false);
assert.equal(isProductionHostedOpen(closed), false);
assert.equal(isProductionHostedOpen(open), true);
assert.equal(isProductionHostedOpen(), false);
console.log('Production build gate passed');
