export type Role = 'reader' | 'parent';

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out';
export type AuthProviderKind = 'local' | 'supabase';

export interface Identity {
  id: string;
  /** Roles are local test-fixture context, not a global role on cloud accounts. */
  role?: Role;
  /** Cloud roles come from active Bookshelf membership, never user metadata. */
  bookshelfRoles?: Record<string, Role>;
  displayName: string;
}

export interface Session {
  identity: Identity;
}

export interface AuthContextValue {
  provider: AuthProviderKind;
  status: AuthStatus;
  session: Session | null;
  requestMagicLink(email: string): Promise<void>;
  signIn(identity: Identity): Promise<void>;
  signOut(): Promise<void>;
}
