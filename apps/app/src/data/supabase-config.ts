/** Public configuration only. Accept the REST URL copied from the dashboard. */
export function normalizeSupabaseUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '').replace(/\/+$/, '');
}

export function readSupabaseConfig(url: string | undefined, publishableKey: string | undefined, legacyAnonKey?: string) {
  const normalizedUrl = normalizeSupabaseUrl(url);
  const key = publishableKey?.trim() || legacyAnonKey?.trim();
  if (!normalizedUrl || !key) throw new Error('Supabase public URL and publishable key are required');
  const parsed = new URL(normalizedUrl);
  if (parsed.username || parsed.password || parsed.search || parsed.hash ||
    (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname)))) {
    throw new Error('Invalid Supabase public URL');
  }
  return { url: normalizedUrl, key };
}
