// Hard fail for EAS production builds until the hosted gate is cleared.
// Runs locally from app.config.ts (eas-cli sets EAS_BUILD_PROFILE) and on the
// EAS builder via the eas-build-pre-install package hook.
// To clear the gate later: set FAMILY_STORY_HOSTED_GATE to "open" in the
// eas.json production env in a reviewed PR.
function assertProductionBuildAllowed(env = process.env) {
  if (env.EAS_BUILD_PROFILE !== 'production') return;
  if (env.FAMILY_STORY_HOSTED_GATE === 'open') return;
  throw new Error(
    'Production builds are blocked until the hosted gate is met (see docs/plan/progress.md). ' +
      'Use the development or preview profile.'
  );
}
module.exports = { assertProductionBuildAllowed };
if (require.main === module) {
  try { assertProductionBuildAllowed(); } catch (e) { console.error(e.message); process.exit(1); }
}
