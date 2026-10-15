import { useEffect, useState, type PropsWithChildren } from 'react';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import type { Session as SupabaseSession } from '@supabase/supabase-js';

import { AuthContext } from '@/auth/auth-context';
import type { AuthContextValue, Session } from '@/auth/types';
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

function callbackCode(url: string): string | undefined {
  try {
    return new URL(url).searchParams.get('code') ?? undefined;
  } catch {
    return undefined;
  }
}

async function completeNativeCallback(url: string): Promise<void> {
  const code = callbackCode(url);
  if (!code) return;

  const client = await getSupabaseClient();
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw new Error('The sign-in link could not be completed');
}

export function SupabaseAuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let mounted = true;
    let removeUrlListener: (() => void) | undefined;
    let unsubscribeAuth: (() => void) | undefined;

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

        const { data } = client.auth.onAuthStateChange((_event, next) => updateSession(next));
        unsubscribeAuth = () => data.subscription.unsubscribe();

        if (Platform.OS !== 'web') {
          const listener = Linking.addEventListener('url', ({ url }) => {
            void completeNativeCallback(url).catch(() => {
              updateSession(null);
            });
          });
          removeUrlListener = () => listener.remove();

          const initialUrl = await Linking.getInitialURL();
          if (initialUrl) {
            try {
              await completeNativeCallback(initialUrl);
            } catch {
              updateSession(null);
            }
          }
        }

        const { data: sessionData, error } = await client.auth.getSession();
        updateSession(error ? null : sessionData.session);
      } catch {
        updateSession(null);
      }
    })();

    return () => {
      mounted = false;
      removeUrlListener?.();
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
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo:
              Platform.OS === 'web'
                ? 'http://localhost:8081/auth/callback'
                : Linking.createURL('auth/callback'),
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
