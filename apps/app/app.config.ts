import type { ConfigContext, ExpoConfig } from 'expo/config';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { assertProductionBuildAllowed, isInternalPreview, isTestFlightPreview, isProductionHostedOpen } = require('./scripts/production-build-gate.cjs');

const appIdentifier = 'com.alipeace.familystory';

function getConfiguredAuthLinkHost(): string | undefined {
  const candidate = process.env.EXPO_PUBLIC_AUTH_LINK_HOST?.trim();
  if (!candidate) return undefined;

  try {
    const url = new URL(`https://${candidate}`);
    if (
      candidate.includes('*') ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      url.host !== candidate.toLowerCase()
    ) {
      throw new Error('Invalid authentication link host');
    }
    return url.hostname;
  } catch {
    throw new Error('EXPO_PUBLIC_AUTH_LINK_HOST must be a bare hostname without a scheme, path, port, or wildcard');
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  assertProductionBuildAllowed();
  const hostedPreview = isInternalPreview() || isTestFlightPreview();
  const authLinkHost = getConfiguredAuthLinkHost();
  const ios: NonNullable<ExpoConfig['ios']> = {
    ...config.ios,
    bundleIdentifier: config.ios?.bundleIdentifier ?? appIdentifier,
  };
  const android: NonNullable<ExpoConfig['android']> = {
    ...config.android,
    package: config.android?.package ?? appIdentifier,
  };

  if (authLinkHost) {
    ios.associatedDomains = [`applinks:${authLinkHost}`];
    android.intentFilters = [{
      action: 'VIEW',
      autoVerify: true,
      data: [{ scheme: 'https', host: authLinkHost, path: '/auth/callback' }],
      category: ['BROWSABLE', 'DEFAULT'],
    }];
  } else {
    delete ios.associatedDomains;
    delete android.intentFilters;
  }

  return {
    ...config,
    name: config.name ?? 'Storytime',
    slug: config.slug ?? 'app',
    ios,
    android,
    plugins: [...(config.plugins ?? []), 'expo-asset'],
    // Hosted UUID routes are resolved after sign-in, never during static export.
    // TestFlight stays a dev preview; the production hosted gate is a separate flag.
    web: { ...config.web, output: (hostedPreview || isProductionHostedOpen()) ? 'single' : config.web?.output },
    extra: {
      ...config.extra,
      familyStoryDevPreview: hostedPreview,
      familyStoryHostedEnabled: isInternalPreview() || isProductionHostedOpen(),
    },
  };
};
