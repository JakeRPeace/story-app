import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSecureStoreAdapter, type SessionStorageLike } from './secure-store-adapter';
import { migrateLegacySupabaseSession } from './legacy-session-migration';
import { readSupabaseConfig } from './supabase-config';
import { isHostedPreviewEnabled } from './hosted-preview';

let clientPromise: Promise<SupabaseClient> | undefined;

async function createSupabaseClient(): Promise<SupabaseClient> {
  const { url, key } = readSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  );

  const { createClient } = await import('@supabase/supabase-js');
  const asyncStorage = (await import('@react-native-async-storage/async-storage')).default;
  let storage: SessionStorageLike = asyncStorage;
  if (Platform.OS !== 'web') {
    const secureStore = await import('expo-secure-store');
    storage = createSecureStoreAdapter(secureStore);
    await migrateLegacySupabaseSession(asyncStorage, storage, url);
  }

  return createClient(url, key, {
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
  if (!isHostedPreviewEnabled()) {
    throw new Error('Supabase client is unavailable outside development, preview, TestFlight, and production builds');
  }

  clientPromise ??= createSupabaseClient();
  try {
    return await clientPromise;
  } catch {
    clientPromise = undefined;
    throw new Error('Supabase client could not be initialized');
  }
}
