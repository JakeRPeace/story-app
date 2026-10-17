import { useContext, useState, type PropsWithChildren } from 'react';

import { AuthContext } from '@/auth/auth-context';
import { SupabaseAuthProvider } from '@/auth/supabase-auth-provider';
import type { AuthContextValue, Identity, Session } from '@/auth/types';
import { isHostedPreviewEnabled } from '@/data/hosted-preview';

const supabaseAuthSelected =
  isHostedPreviewEnabled() && process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'supabase';

function LocalAuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const value: AuthContextValue = {
    provider: 'local',
    status: session ? 'signed-in' : 'signed-out',
    session,
    requestMagicLink: async () => {
      throw new Error('Magic-link sign-in is unavailable in local auth mode');
    },
    signIn: async (identity: Identity) => setSession({ identity }),
    signOut: async () => setSession(null),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Local test identities remain the default, including in Expo Go. */
export function AuthProvider({ children }: PropsWithChildren) {
  return supabaseAuthSelected ? (
    <SupabaseAuthProvider>{children}</SupabaseAuthProvider>
  ) : (
    <LocalAuthProvider>{children}</LocalAuthProvider>
  );
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used within AuthProvider');
  return auth;
}
