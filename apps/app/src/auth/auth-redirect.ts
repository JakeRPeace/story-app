export const AUTH_CALLBACK_PATH = '/auth/callback';
export const APP_AUTH_SCHEME = 'com.alipeace.familystory:';

/** Normalize trailing slashes before checking whether a pathname targets the auth callback route. */
export function isAuthCallbackPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname.replace(/\/+$/, '') === AUTH_CALLBACK_PATH;
}

/** Accept only a bare hostname for app-link configuration. */
export function getConfiguredAuthLinkHost(value = process.env.EXPO_PUBLIC_AUTH_LINK_HOST): string | undefined {
  const candidate = value?.trim();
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

function hasNoCredentialsOrExtraParts(url: URL): boolean {
  return !url.username && !url.password && !url.search && !url.hash;
}

function isPrivateLanIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return false;
    const value = Number(part);
    if (value < 0 || value > 255) return false;
    octets.push(value);
  }
  const [a, b] = octets;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isLocalDevHttpHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || isPrivateLanIpv4(hostname);
}

export function isAllowedAuthRedirect(
  value: string,
  options: { isDevelopment: boolean; authLinkHost?: string },
): boolean {
  try {
    const url = new URL(value);
    if (!hasNoCredentialsOrExtraParts(url)) return false;

    if (url.protocol === APP_AUTH_SCHEME) {
      if (!options.isDevelopment || url.port) return false;
      // Linking.createURL('/auth/callback') may produce the empty-host form
      // `scheme:///auth/callback`; accept Expo's two-slash authority form too.
      return (url.hostname === '' && url.pathname === AUTH_CALLBACK_PATH) ||
        (url.hostname === 'auth' && url.pathname === '/callback');
    }

    if (url.protocol === 'http:') {
      return options.isDevelopment && isLocalDevHttpHost(url.hostname) &&
        url.port === '8081' && url.pathname === AUTH_CALLBACK_PATH;
    }

    if (url.protocol === 'https:') {
      const expectedHost = getConfiguredAuthLinkHost(options.authLinkHost);
      return !url.port && expectedHost !== undefined && url.hostname === expectedHost &&
        url.pathname === AUTH_CALLBACK_PATH;
    }

    return false;
  } catch {
    return false;
  }
}

export function isAllowedDevelopmentAuthRedirect(value: string, authLinkHost?: string): boolean {
  return isAllowedAuthRedirect(value, { isDevelopment: true, authLinkHost });
}

/** Resolve a callback URL and enforce its platform-specific allowlist. */
export function resolveAuthRedirectUrl(
  override: string | undefined,
  createUrl: (path: string) => string,
  isDevelopment: boolean,
  authLinkHost = process.env.EXPO_PUBLIC_AUTH_LINK_HOST,
): string {
  const configuredUrl = override?.trim();
  const redirectUrl = configuredUrl || createUrl(AUTH_CALLBACK_PATH);
  if (!isAllowedAuthRedirect(redirectUrl, { isDevelopment, authLinkHost })) {
    throw new Error('Unsupported sign-in redirect URL');
  }
  return redirectUrl;
}
