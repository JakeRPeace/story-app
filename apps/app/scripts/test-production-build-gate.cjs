const assert = require('node:assert');
const { assertProductionBuildAllowed: g } = require('./production-build-gate.cjs');
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production' }), /hosted gate/);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'closed' }), /hosted gate/);
g({ EAS_BUILD_PROFILE: 'production', FAMILY_STORY_HOSTED_GATE: 'open' });
g({ EAS_BUILD_PROFILE: 'preview' }); g({ EAS_BUILD_PROFILE: 'development' }); g({});
console.log('Production build gate passed');
