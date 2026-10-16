import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSecureStoreAdapter, type SessionStorageLike } from './secure-store-adapter';
import { migrateLegacySupabaseSession } from './legacy-session-migration';

let clientPromise: Promise<SupabaseClient> | undefined;

async function createSupabaseClient(): Promise<SupabaseClient> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error('Supabase public URL and anon key are required for the Supabase provider');
  }

  const { createClient } = await import('@supabase/supabase-js');
  const asyncStorage = (await import('@react-native-async-storage/async-storage')).default;
  let storage: SessionStorageLike = asyncStorage;
  if (Platform.OS !== 'web') {
    const secureStore = await import('expo-secure-store');
    storage = createSecureStoreAdapter(secureStore);
    await migrateLegacySupabaseSession(asyncStorage, storage, url);
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
      persistSession: true,
      storage,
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
