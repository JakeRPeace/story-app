import { useEffect, useState, type PropsWithChildren } from 'react';
import * as Linking from 'expo-linking';
import { AppState, type AppStateStatus } from 'react-native';
import type { Session as SupabaseSession, SupabaseClient } from '@supabase/supabase-js';

import { AuthContext } from '@/auth/auth-context';
import type { AuthContextValue, Session } from '@/auth/types';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import { getSupabaseClient } from '@/data/supabase-client';

function appSession(session: SupabaseSession | null): Session | null {
  if (!session) return null;
  return {
    identity: {
      id: session.user.id,
      displayName: 'Signed-in account',
    },
  };
}

export function SupabaseAuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let mounted = true;
    let unsubscribeAuth: (() => void) | undefined;
    let authClient: SupabaseClient | undefined;

    const syncAutoRefresh = (nextState: AppStateStatus | null) => {
      if (!authClient) return;
      if (nextState === 'active') {
        void authClient.auth.startAutoRefresh();
      } else {
        void authClient.auth.stopAutoRefresh();
      }
    };

    const appStateSubscription = AppState.addEventListener('change', syncAutoRefresh);

    const updateSession = (next: SupabaseSession | null) => {
      if (!mounted) return;
      const nextSession = appSession(next);
      setSession(nextSession);
      setStatus(nextSession ? 'signed-in' : 'signed-out');
    };

    void (async () => {
      try {
        const client = await getSupabaseClient();
        if (!mounted) return;
        authClient = client;
        syncAutoRefresh(AppState.currentState);

        const { data } = client.auth.onAuthStateChange((_event, next) => updateSession(next));
        unsubscribeAuth = () => data.subscription.unsubscribe();

        const { data: sessionData, error } = await client.auth.getSession();
        updateSession(error ? null : sessionData.session);
      } catch {
        updateSession(null);
      }
    })();

    return () => {
      mounted = false;
      appStateSubscription.remove();
      if (authClient) void authClient.auth.stopAutoRefresh();
      unsubscribeAuth?.();
    };
  }, []);

  const value: AuthContextValue = {
    provider: 'supabase',
    status,
    session,
    requestMagicLink: async (email) => {
      try {
        const client = await getSupabaseClient();
        const emailRedirectTo = resolveAuthRedirectUrl(
          process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL,
          () => Linking.createURL('/auth/callback', { isTripleSlashed: true }),
          __DEV__,
        );
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo,
          },
        });
        if (error) throw new Error('The sign-in link could not be sent');
      } catch {
        throw new Error('The sign-in link could not be sent');
      }
    },
    signIn: async () => {
      throw new Error('Test-user sign-in is unavailable with Supabase auth');
    },
    signOut: async () => {
      try {
        const client = await getSupabaseClient();
        const { error } = await client.auth.signOut();
        if (error) throw new Error('Sign-out could not be completed');
        setSession(null);
        setStatus('signed-out');
      } catch {
        throw new Error('Sign-out could not be completed');
      }
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
