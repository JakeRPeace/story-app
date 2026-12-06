import { useContext, useState, type PropsWithChildren } from 'react';

import { bookshelves, readerRelationships } from '@/fixtures/family';
import type { AuthContextValue, Identity, Role, Session } from '@/auth/types';

import { AuthContext } from '@/auth/auth-context';
import { clearInvitePrefills } from '@/data/invite-prefill';
import { clearPendingInvitationOnSignOut } from '@/auth/pending-invitation';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';
import { SupabaseAuthProvider } from '@/auth/supabase-auth-provider';
import { isHostedPreviewEnabled } from '@/data/hosted-preview';

const supabaseAuthSelected =
  isHostedPreviewEnabled() && process.env.EXPO_PUBLIC_AUTH_PROVIDER !== 'local';

function LocalAuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const value: AuthContextValue = {
    provider: 'local',
    status: session ? 'signed-in' : 'signed-out',
    session,
    authLoadError: false,
    requestMagicLink: async () => {
      throw new Error('Magic-link sign-in is unavailable in local auth mode');
    },
    refresh: async () => {},
    signIn: async (identity: Identity) => {
      const bookshelfRoles: Record<string, Role> = {};
      for (const shelf of bookshelves) {
        if (shelf.ownerId === identity.id) bookshelfRoles[shelf.id] = 'parent';
        else if (readerRelationships.some((member) => member.personId === identity.id && member.bookshelfId === shelf.id && member.status === 'active')) bookshelfRoles[shelf.id] = 'reader';
      }
      setSession({ identity: { ...identity, bookshelfRoles } });
    },
    signOut: async () => {
      clearInvitePrefills();
      const cleanup = clearPendingInvitationOnSignOut(getPendingInvitationStorage());
      setSession(null);
      try {
        await cleanup;
      } catch {
        // Sign-out succeeds even if local cleanup is unavailable.
      }
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Supabase magic-link auth is the default; local test identities require EXPO_PUBLIC_AUTH_PROVIDER=local. */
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
