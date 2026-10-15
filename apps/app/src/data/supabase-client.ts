import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

let clientPromise: Promise<SupabaseClient> | undefined;

async function createSupabaseClient(): Promise<SupabaseClient> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error('Supabase public URL and anon key are required for the Supabase provider');
  }

  const { createClient } = await import('@supabase/supabase-js');
  const nativeStorage =
    Platform.OS === 'web'
      ? undefined
      : (await import('@react-native-async-storage/async-storage')).default;

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: Platform.OS === 'web',
      flowType: 'pkce',
      persistSession: true,
      ...(nativeStorage ? { storage: nativeStorage } : {}),
    },
  });
}

/**
 * Create the public client only when a Supabase-backed provider/repository is
 * selected. The local app path never reads or requires Supabase configuration.
 */
export async function getSupabaseClient(): Promise<SupabaseClient> {
  if (!__DEV__) {
    throw new Error('Supabase client is unavailable outside development builds');
  }

  clientPromise ??= createSupabaseClient();
  try {
    return await clientPromise;
  } catch {
    clientPromise = undefined;
    throw new Error('Supabase client could not be initialized');
  }
}
