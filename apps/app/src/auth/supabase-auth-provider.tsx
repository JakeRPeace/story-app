import { useEffect, useState, type PropsWithChildren } from 'react';
import * as Linking from 'expo-linking';
import { AppState, type AppStateStatus } from 'react-native';
import type { Session as SupabaseSession, SupabaseClient } from '@supabase/supabase-js';

import { AuthContext } from '@/auth/auth-context';
import type { AuthContextValue, Session, Role } from '@/auth/types';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import { getSupabaseClient } from '@/data/supabase-client';

async function appSession(session: SupabaseSession | null, client: SupabaseClient): Promise<Session | null> {
  if (!session) return null;
  const [members, shelves] = await Promise.all([
    client.from('bookshelf_members').select('bookshelf_id, role').eq('user_id', session.user.id).eq('status', 'active'),
    client.from('bookshelves').select('id').eq('owner_id', session.user.id),
  ]);
  if (members.error || shelves.error) throw new Error('Could not load account access');
  const bookshelfRoles: Record<string, Role> = {};
  for (const row of members.data ?? []) {
    if (row.role === 'reader' || row.role === 'parent') bookshelfRoles[row.bookshelf_id] = row.role;
  }
  for (const row of shelves.data ?? []) bookshelfRoles[row.id] = 'parent';
  return {
    identity: {
      id: session.user.id,
      displayName: 'Signed-in account',
      bookshelfRoles,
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
    let sessionVersion = 0;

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
      const version = ++sessionVersion;
      setSession(null);
      setStatus(next ? 'loading' : 'signed-out');
      if (!next || !authClient) return;
      // Supabase auth callbacks run under its session lock. Schedule database
      // reads after that callback returns, then discard any stale completion.
      setTimeout(() => {
        if (!mounted || version !== sessionVersion || !authClient) return;
        void appSession(next, authClient).then((resolved) => {
          if (!mounted || version !== sessionVersion) return;
          setSession(resolved);
          setStatus(resolved ? 'signed-in' : 'signed-out');
        }).catch(() => {
          if (!mounted || version !== sessionVersion) return;
          setSession(null);
          setStatus('signed-out');
        });
      }, 0);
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
            shouldCreateUser: false,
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
