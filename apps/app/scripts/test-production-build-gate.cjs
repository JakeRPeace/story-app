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
g({ EAS_BUILD_PROFILE: 'testflight' }, {
  build: {
    testflight: { distribution: 'store', environment: 'preview', env: { EXPO_PUBLIC_MUX_UPLOAD: 'on' } },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
  },
});
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'testflight' }, {
    build: {
      testflight: { distribution: 'store', environment: 'preview', env: { EXPO_PUBLIC_MUX_UPLOAD: 'maybe' } },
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

// development and preview may opt into local debug login. store, testflight,
// and production fail when either provider resolves to local, including when
// the hosted gate is open or the value comes from eas.json rather than the shell.
for (const profile of ['development', 'preview']) {
  g({ EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed);
  g({ EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_STORY_REPOSITORY: 'local' }, closed);
  g({
    EAS_BUILD_PROFILE: profile,
    EXPO_PUBLIC_AUTH_PROVIDER: 'local',
    EXPO_PUBLIC_STORY_REPOSITORY: 'local',
  }, open);
}
const localProvider = /auth provider or stories provider to local/;
for (const profile of ['testflight', 'production']) {
  assert.throws(() => g({ EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, open), localProvider);
  assert.throws(() => g({ EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_STORY_REPOSITORY: 'local' }, open), localProvider);
}
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'preview', EAS_BUILD_DISTRIBUTION: 'store', EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, open),
  localProvider,
);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'development', EAS_BUILD_DISTRIBUTION: 'store', EXPO_PUBLIC_STORY_REPOSITORY: 'local' }, open),
  localProvider,
);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'testflight', EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed),
  localProvider,
);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'production' }, {
  build: {
    production: {
      distribution: 'store',
      env: { FAMILY_STORY_HOSTED_GATE: 'open', EXPO_PUBLIC_AUTH_PROVIDER: 'local' },
    },
  },
}), localProvider);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'testflight' }, {
  build: {
    testflight: {
      distribution: 'store',
      environment: 'preview',
      env: { EXPO_PUBLIC_MUX_UPLOAD: 'off', EXPO_PUBLIC_STORY_REPOSITORY: 'local' },
    },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'open' } },
  },
}), localProvider);
assert.throws(() => g({ EAS_BUILD_PROFILE: 'preview', EAS_BUILD_DISTRIBUTION: 'store' }, {
  build: {
    preview: { distribution: 'internal', env: { EXPO_PUBLIC_AUTH_PROVIDER: 'local' } },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'open' } },
  },
}), localProvider);
g({
  EAS_BUILD_PROFILE: 'production',
  EXPO_PUBLIC_AUTH_PROVIDER: 'supabase',
  EXPO_PUBLIC_STORY_REPOSITORY: 'supabase',
}, {
  build: {
    production: {
      distribution: 'store',
      env: { FAMILY_STORY_HOSTED_GATE: 'open', EXPO_PUBLIC_AUTH_PROVIDER: 'local', EXPO_PUBLIC_STORY_REPOSITORY: 'local' },
    },
  },
});
// Production bundles (expo export, eas update, production prebuild) reject local
// providers even with no EAS profile. Unset stays the Supabase default. The
// hosted gate still returns early without a profile, so a closed gate does not
// fail a profile-less export. development and preview may still opt in.
assert.throws(() => g({ NODE_ENV: 'production', EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed), localProvider);
assert.throws(() => g({ NODE_ENV: 'production', EXPO_PUBLIC_STORY_REPOSITORY: 'local' }, closed), localProvider);
assert.throws(() => g({
  NODE_ENV: 'production',
  EXPO_PUBLIC_AUTH_PROVIDER: 'local',
  EXPO_PUBLIC_STORY_REPOSITORY: 'local',
}, open), localProvider);
g({ NODE_ENV: 'production' }, closed);
g({
  NODE_ENV: 'production',
  EXPO_PUBLIC_AUTH_PROVIDER: 'supabase',
  EXPO_PUBLIC_STORY_REPOSITORY: 'supabase',
}, closed);
g({ NODE_ENV: 'production', EXPO_PUBLIC_AUTH_PROVIDER: '' }, closed);
for (const profile of ['development', 'preview']) {
  g({ NODE_ENV: 'production', EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed);
  g({ NODE_ENV: 'production', EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_STORY_REPOSITORY: 'local' }, closed);
}
g({ NODE_ENV: 'development', EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed);
g({ EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, closed);
assert.throws(
  () => g({ NODE_ENV: 'production', EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_AUTH_PROVIDER: 'local' }, open),
  localProvider,
);

// Simulator preview profile passes against checked-in eas.json and rejects store/non-simulator/production-env misuse.
g({ EAS_BUILD_PROFILE: 'simulator' });
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'simulator' }), true);
const simulatorConfig = {
  build: {
    simulator: {
      distribution: 'internal',
      environment: 'preview',
      ios: { simulator: true },
    },
    production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
  },
};
g({ EAS_BUILD_PROFILE: 'simulator' }, simulatorConfig);
assert.equal(isInternalPreview({ EAS_BUILD_PROFILE: 'simulator' }, simulatorConfig), true);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'simulator', EAS_BUILD_DISTRIBUTION: 'store' }, simulatorConfig),
  /hosted gate/,
);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'simulator' }, {
    build: {
      simulator: { distribution: 'internal', environment: 'preview', ios: { simulator: false } },
      production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
    },
  }),
  /hosted gate/,
);
assert.throws(
  () => g({ EAS_BUILD_PROFILE: 'simulator' }, {
    build: {
      simulator: { distribution: 'internal', environment: 'production', ios: { simulator: true } },
      production: { distribution: 'store', env: { FAMILY_STORY_HOSTED_GATE: 'closed' } },
    },
  }),
  /hosted gate/,
);
console.log('Production build gate passed');
