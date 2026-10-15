export const AUTH_CALLBACK_PATH = '/auth/callback';

/** Resolve an optional exact redirect override or build the platform callback URL. */
export function resolveAuthRedirectUrl(
  override: string | undefined,
  createUrl: (path: string) => string,
): string {
  const configuredUrl = override?.trim();
  return configuredUrl || createUrl(AUTH_CALLBACK_PATH);
}
