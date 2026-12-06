// EAS-only hosted-readiness gate. Local expo run / prebuild / Xcode archives
// are not covered unless an EAS profile or store distribution is supplied.
const fs = require('node:fs');
const path = require('node:path');

function readCommittedEasConfig() {
  const easConfigPath = path.join(__dirname, '..', 'eas.json');
  return JSON.parse(fs.readFileSync(easConfigPath, 'utf8'));
}

// The committed production profile is the sole authority for opening the gate.
// EAS dashboard variables cannot override a closed or missing eas.json value.
function assertProductionBuildAllowed(env = process.env, easConfig = readCommittedEasConfig()) {
  const profile = env.EAS_BUILD_PROFILE;
  const configuredDistribution = profile ? easConfig.build?.[profile]?.distribution : undefined;
  const distribution = env.EAS_BUILD_DISTRIBUTION || configuredDistribution;
  const storeDistribution = typeof distribution === 'string' && distribution.toLowerCase() === 'store';
  const hostedGateOpen = easConfig.build?.production?.env?.FAMILY_STORY_HOSTED_GATE === 'open';

  // Local expo run and Xcode archive commands have no EAS profile and are
  // outside this gate unless an EAS distribution is explicitly supplied.
  if (!profile && !storeDistribution) return;

  const nonReleaseProfile = profile === 'development' || profile === 'preview';
  if (nonReleaseProfile && !storeDistribution) return;
  if (isTestFlightPreview(env, easConfig)) return;
  if (hostedGateOpen) return;

  throw new Error(
    'This EAS build is blocked until the hosted gate is opened in committed apps/app/eas.json ' +
      '(see docs/plan/progress.md).'
  );
}
function isInternalPreview(env = process.env, easConfig = readCommittedEasConfig()) {
  return env.EAS_BUILD_PROFILE === 'preview' &&
    (env.EAS_BUILD_DISTRIBUTION || easConfig.build?.preview?.distribution) === 'internal';
}
function isTestFlightPreview(env = process.env, easConfig = readCommittedEasConfig()) {
  const configured = easConfig.build?.testflight;
  const distribution = env.EAS_BUILD_DISTRIBUTION || configured?.distribution;
  return (
    env.EAS_BUILD_PROFILE === 'testflight' &&
    typeof distribution === 'string' &&
    distribution.toLowerCase() === 'store' &&
    configured?.distribution === 'store' &&
    configured?.environment === 'preview' &&
    configured?.env?.EXPO_PUBLIC_MUX_UPLOAD === 'off'
  );
}
function isProductionHostedOpen(easConfig = readCommittedEasConfig()) {
  return easConfig.build?.production?.env?.FAMILY_STORY_HOSTED_GATE === 'open';
}
module.exports = { assertProductionBuildAllowed, isInternalPreview, isTestFlightPreview, isProductionHostedOpen };
if (require.main === module) {
  try { assertProductionBuildAllowed(); } catch (e) { console.error(e.message); process.exit(1); }
}
