export const AUTH_CALLBACK_PATH = '/auth/callback';
export const APP_AUTH_SCHEME = 'com.alipeace.familystory:';

export function isAllowedDevelopmentAuthRedirect(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === APP_AUTH_SCHEME || url.protocol === 'https:') return true;
    return url.origin === 'http://localhost:8081';
  } catch {
    return false;
  }
}

/** Resolve an optional exact redirect override or build the platform callback URL. */
export function resolveAuthRedirectUrl(
  override: string | undefined,
  createUrl: (path: string) => string,
  isDevelopment: boolean,
): string {
  const configuredUrl = override?.trim();
  const redirectUrl = configuredUrl || createUrl(AUTH_CALLBACK_PATH);
  if (isDevelopment && !isAllowedDevelopmentAuthRedirect(redirectUrl)) {
    throw new Error('Unsupported development sign-in redirect URL');
  }
  return redirectUrl;
}
