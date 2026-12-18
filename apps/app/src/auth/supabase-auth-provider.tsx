import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import * as Linking from 'expo-linking';
import { AppState, type AppStateStatus } from 'react-native';
import type { Session as SupabaseSession, SupabaseClient } from '@supabase/supabase-js';

import { AuthContext } from '@/auth/auth-context';
import { clearInvitePrefills } from '@/data/invite-prefill';
import { clearPendingInvitationOnSignOut } from '@/auth/pending-invitation';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';
import type { AuthContextValue, Session, Role } from '@/auth/types';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import { reportClientFailure, withFailurePhase } from '@/data/client-failure-reporting';
import { getSupabaseClient } from '@/data/supabase-client';

async function appSession(session: SupabaseSession | null, client: SupabaseClient): Promise<Session | null> {
  if (!session) return null;
  const [members, shelves, profile] = await Promise.all([
    client.from('bookshelf_members').select('bookshelf_id, role').eq('user_id', session.user.id).eq('status', 'active'),
    client.from('bookshelves').select('id').eq('owner_id', session.user.id),
    client.from('profiles').select('display_name, avatar_key').eq('user_id', session.user.id).maybeSingle(),
  ]);
  if (members.error) throw withFailurePhase('bookshelf_members', members.error, members.status);
  if (shelves.error) throw withFailurePhase('bookshelves', shelves.error, shelves.status);
  if (profile.error) throw withFailurePhase('profiles', profile.error, profile.status);
  const bookshelfRoles: Record<string, Role> = {};
  for (const row of members.data ?? []) {
    if (row.role === 'reader' || row.role === 'parent') bookshelfRoles[row.bookshelf_id] = row.role;
  }
  for (const row of shelves.data ?? []) bookshelfRoles[row.id] = 'parent';
  const metadataName = session.user.user_metadata?.display_name;
  const displayName = profile.data?.display_name ?? (typeof metadataName === 'string' && metadataName.trim()
    ? metadataName.trim()
    : 'Signed-in account');
  const avatarKey = profile.data?.avatar_key;
  return {
    identity: {
      id: session.user.id,
      displayName,
      bookshelfRoles,
      profileComplete: !!profile.data,
      ...(avatarKey === 'flower' || avatarKey === 'leaf' || avatarKey === 'bird' || avatarKey === 'book'
        ? { avatarKey }
        : {}),
    },
  };
}

function fallbackSession(session: SupabaseSession): Session {
  const metadataName = session.user.user_metadata?.display_name;
  return {
    identity: {
      id: session.user.id,
      displayName: typeof metadataName === 'string' && metadataName.trim()
        ? metadataName.trim()
        : 'Signed-in account',
      bookshelfRoles: {},
    },
  };
}

export function SupabaseAuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [authLoadError, setAuthLoadError] = useState(false);
  const clientRef = useRef<SupabaseClient | undefined>(undefined);
  const sessionVersion = useRef(0);

  useEffect(() => {
    let mounted = true;
    let unsubscribeAuth: (() => void) | undefined;
    let authClient: SupabaseClient | undefined;
    let lastUserId: string | undefined;

    const syncAutoRefresh = (nextState: AppStateStatus | string | null | undefined) => {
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
      const version = ++sessionVersion.current;
      setSession((current) => next && current?.identity.id === next.user.id ? current : null);
      setAuthLoadError(false);
      setStatus(next ? 'loading' : 'signed-out');
      if (!next || !authClient) return;
      // Supabase auth callbacks run under its session lock. Schedule database
      // reads after that callback returns, then discard any stale completion.
      setTimeout(() => {
        if (!mounted || version !== sessionVersion.current || !authClient) return;
        void appSession(next, authClient).then((resolved) => {
          if (!mounted || version !== sessionVersion.current) return;
          setSession(resolved);
          setAuthLoadError(false);
          setStatus(resolved ? 'signed-in' : 'signed-out');
        }).catch((error) => {
          if (!mounted || version !== sessionVersion.current) return;
          reportClientFailure({ source: 'auth.load', error });
          setSession((current) => {
            if (sessionVersion.current !== version) return current;
            return current?.identity.id === next.user.id ? current : fallbackSession(next);
          });
          setAuthLoadError(true);
          setStatus('signed-in');
        });
      }, 0);
    };

    void (async () => {
      try {
        const client = await getSupabaseClient();
        if (!mounted) return;
        authClient = client;
        clientRef.current = client;
        syncAutoRefresh(AppState.currentState);

        const { data } = client.auth.onAuthStateChange((event, next) => {
          if (event === 'SIGNED_IN' && next?.user.id) {
            if (lastUserId && lastUserId !== next.user.id) clearInvitePrefills();
            lastUserId = next.user.id;
          }
          if (event === 'SIGNED_OUT') {
            lastUserId = undefined;
            clearInvitePrefills();
            void clearPendingInvitationOnSignOut(getPendingInvitationStorage()).catch(() => {});
          }
          updateSession(next);
        });
        unsubscribeAuth = () => data.subscription.unsubscribe();

        const { data: sessionData, error } = await client.auth.getSession();
        if (error) throw error;
        lastUserId = sessionData.session?.user.id;
        updateSession(sessionData.session);
      } catch (error) {
        reportClientFailure({ source: 'auth.load', phase: 'getSession', error });
        updateSession(null);
        if (mounted) setAuthLoadError(true);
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
    authLoadError,
    requestMagicLink: async (email, createAccount = false) => {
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
            shouldCreateUser: createAccount,
          },
        });
        if (error) {
          const code = typeof error === 'object' && 'code' in error ? String(error.code ?? '') : '';
          const status = typeof error === 'object' && 'status' in error ? Number(error.status) : undefined;
          const message = typeof error.message === 'string' ? error.message : '';
          // Log In: a missing account resolves like a sent link, with no distinct authCode.
          if (!createAccount && (code === 'otp_disabled' || /signups?\s+not\s+allowed/i.test(message))) {
            return;
          }
          reportClientFailure({ source: 'auth.load', phase: 'sendSignInLink', error });
          const classified = new Error('The sign-in link could not be sent') as Error & { authCode?: string };
          if (status === 429 || code === 'over_email_send_rate_limit' || /rate\s*limit/i.test(message)) {
            classified.authCode = 'rate-limit';
          } else if (code === 'email_address_invalid' || code === 'validation_failed') {
            classified.authCode = 'invalid-email';
          }
          throw classified;
        }
      } catch (caught) {
        if (caught instanceof Error && 'authCode' in caught) throw caught;
        throw new Error('The sign-in link could not be sent');
      }
    },
    refresh: async () => {
      const previousSession = session;
      const previousStatus = status;
      const version = ++sessionVersion.current;
      setAuthLoadError(false);
      setStatus('loading');
      try {
        const client = clientRef.current ?? await getSupabaseClient();
        clientRef.current = client;
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        const resolved = await appSession(data.session, client);
        if (version !== sessionVersion.current) return;
        setSession(resolved);
        setAuthLoadError(false);
        setStatus(resolved ? 'signed-in' : 'signed-out');
      } catch (error) {
        reportClientFailure({ source: 'auth.refresh', error });
        if (version === sessionVersion.current) {
          setSession(previousSession);
          setAuthLoadError(true);
          setStatus(previousSession ? 'signed-in' : previousStatus);
        }
        throw new Error('Could not refresh your account');
      }
    },
    signIn: async () => {
      throw new Error('Test-user sign-in is unavailable with Supabase auth');
    },
    signOut: async () => {
      clearInvitePrefills();
      const cleanup = clearPendingInvitationOnSignOut(getPendingInvitationStorage()).catch(() => {});
      try {
        const client = await getSupabaseClient();
        const { error } = await client.auth.signOut();
        if (error) throw error;
        try {
          await cleanup;
        } catch {
          // Sign-out succeeds even if local cleanup is unavailable.
        }
        setSession(null);
        setAuthLoadError(false);
        setStatus('signed-out');
      } catch (error) {
        reportClientFailure({ source: 'auth.load', phase: 'signOut', error });
        throw new Error('Sign-out could not be completed');
      }
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
