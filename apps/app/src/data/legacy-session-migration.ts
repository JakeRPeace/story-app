export type SessionStorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Supabase's default storage key is based on the first label in its URL host. */
export function legacySupabaseSessionKeys(supabaseUrl: string): [string, string] {
  const host = new URL(supabaseUrl).hostname;
  const projectRef = host.split('.')[0];
  if (!projectRef) throw new Error('Supabase URL must include a project host');
  const sessionKey = `sb-${projectRef}-auth-token`;
  return [sessionKey, `${sessionKey}-code-verifier`];
}

/** Copy any pre-SecureStore native sessions, then remove their AsyncStorage copies. */
export async function migrateLegacySupabaseSession(
  oldStorage: SessionStorageLike,
  secureStorage: SessionStorageLike,
  supabaseUrl: string,
): Promise<void> {
  for (const key of legacySupabaseSessionKeys(supabaseUrl)) {
    const oldValue = await oldStorage.getItem(key);
    if (oldValue === null) continue;

    const secureValue = await secureStorage.getItem(key);
    if (secureValue === null) await secureStorage.setItem(key, oldValue);
    await oldStorage.removeItem(key);
  }
}
