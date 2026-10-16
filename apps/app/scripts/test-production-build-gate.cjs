const assert = require('node:assert');
const { assertProductionBuildAllowed: g } = require('./production-build-gate.cjs');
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
console.log('Production build gate passed');
