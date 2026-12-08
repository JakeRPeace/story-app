// The hosted-readiness gate is EAS-only. The local-provider guard also covers
// production bundles (NODE_ENV=production): expo export, eas update, and
// production prebuild. Development and preview profiles may still opt into
// local debug login. Local expo start and local prebuild stay development mode.
const fs = require('node:fs');
const path = require('node:path');

function readCommittedEasConfig() {
  const easConfigPath = path.join(__dirname, '..', 'eas.json');
  return JSON.parse(fs.readFileSync(easConfigPath, 'utf8'));
}

function configuredDistribution(env, easConfig) {
  const profile = env.EAS_BUILD_PROFILE;
  return env.EAS_BUILD_DISTRIBUTION || (profile ? easConfig.build?.[profile]?.distribution : undefined);
}

function isStoreDistribution(env, easConfig) {
  const distribution = configuredDistribution(env, easConfig);
  return typeof distribution === 'string' && distribution.toLowerCase() === 'store';
}

// Store, TestFlight, and production must not ship debug login. An eas.json typo
// or an EAS env override of either provider to `local` fails the build. An
// explicit env value wins over the committed profile; otherwise the profile env
// is the resolved value. Unset stays the Supabase default, not local.
function resolvedProvider(env, easConfig, name) {
  if (Object.prototype.hasOwnProperty.call(env, name) && env[name] != null && env[name] !== '') {
    return env[name];
  }
  const profile = env.EAS_BUILD_PROFILE;
  return profile ? easConfig.build?.[profile]?.env?.[name] : undefined;
}

function isProductionBundle(env) {
  return env.NODE_ENV === 'production';
}

function assertReleaseProvidersNotLocal(env, easConfig) {
  const profile = env.EAS_BUILD_PROFILE;
  const releaseBuild = isStoreDistribution(env, easConfig) || profile === 'testflight' || profile === 'production';
  const devOptIn = profile === 'development' || profile === 'preview';
  // eas update and expo export set NODE_ENV=production before app config runs.
  // development and preview stay allowed to opt into local debug login.
  const productionBundle = isProductionBundle(env) && !devOptIn;
  if (!releaseBuild && !productionBundle) return;
  const auth = resolvedProvider(env, easConfig, 'EXPO_PUBLIC_AUTH_PROVIDER');
  const stories = resolvedProvider(env, easConfig, 'EXPO_PUBLIC_STORY_REPOSITORY');
  if (auth === 'local' || stories === 'local') {
    throw new Error(
      'Store, TestFlight, production builds, and production exports cannot resolve the auth provider or stories provider to local ' +
        '(EXPO_PUBLIC_AUTH_PROVIDER or EXPO_PUBLIC_STORY_REPOSITORY). Debug login stays opt-in and off for these builds.'
    );
  }
}

// The committed production profile is the sole authority for opening the gate.
// EAS dashboard variables cannot override a closed or missing eas.json value.
function assertProductionBuildAllowed(env = process.env, easConfig = readCommittedEasConfig()) {
  assertReleaseProvidersNotLocal(env, easConfig);
  const profile = env.EAS_BUILD_PROFILE;
  const storeDistribution = isStoreDistribution(env, easConfig);
  const hostedGateOpen = easConfig.build?.production?.env?.FAMILY_STORY_HOSTED_GATE === 'open';

  // Local expo run and Xcode archive commands have no EAS profile and are
  // outside this gate unless an EAS distribution is explicitly supplied.
  if (!profile && !storeDistribution) return;

  const nonReleaseProfile = profile === 'development' || profile === 'preview';
  if (nonReleaseProfile && !storeDistribution) return;
  if (isSimulatorPreview(env, easConfig) && !storeDistribution) return;
  if (isTestFlightPreview(env, easConfig)) return;
  if (hostedGateOpen) return;

  throw new Error(
    'This EAS build is blocked until the hosted gate is opened in committed apps/app/eas.json ' +
      '(see docs/plan/progress.md).'
  );
}
function isSimulatorPreview(env = process.env, easConfig = readCommittedEasConfig()) {
  const configured = easConfig.build?.simulator;
  const distribution = env.EAS_BUILD_DISTRIBUTION || configured?.distribution;
  return (
    env.EAS_BUILD_PROFILE === 'simulator' &&
    distribution === 'internal' &&
    configured?.distribution === 'internal' &&
    configured?.environment === 'preview' &&
    configured?.ios?.simulator === true
  );
}
function isInternalPreview(env = process.env, easConfig = readCommittedEasConfig()) {
  if (isSimulatorPreview(env, easConfig)) return true;
  return env.EAS_BUILD_PROFILE === 'preview' &&
    (env.EAS_BUILD_DISTRIBUTION || easConfig.build?.preview?.distribution) === 'internal';
}
function isTestFlightPreview(env = process.env, easConfig = readCommittedEasConfig()) {
  const configured = easConfig.build?.testflight;
  const distribution = env.EAS_BUILD_DISTRIBUTION || configured?.distribution;
  const muxFlag = configured?.env?.EXPO_PUBLIC_MUX_UPLOAD;
  return (
    env.EAS_BUILD_PROFILE === 'testflight' &&
    typeof distribution === 'string' &&
    distribution.toLowerCase() === 'store' &&
    configured?.distribution === 'store' &&
    configured?.environment === 'preview' &&
    (muxFlag === 'off' || muxFlag === 'on')
  );
}
function isProductionHostedOpen(easConfig = readCommittedEasConfig()) {
  return easConfig.build?.production?.env?.FAMILY_STORY_HOSTED_GATE === 'open';
}
module.exports = { assertProductionBuildAllowed, isInternalPreview, isSimulatorPreview, isTestFlightPreview, isProductionHostedOpen };
if (require.main === module) {
  try { assertProductionBuildAllowed(); } catch (e) { console.error(e.message); process.exit(1); }
}
