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
  /** False when a new cloud account still needs the basic profile step. */
  profileComplete?: boolean;
  avatarKey?: 'flower' | 'leaf' | 'bird' | 'book';
}

export interface Session {
  identity: Identity;
}

export interface AuthContextValue {
  provider: AuthProviderKind;
  status: AuthStatus;
  session: Session | null;
  /** Account/session is retained when contextual access data needs retrying. */
  authLoadError: boolean;
  requestMagicLink(email: string, createAccount?: boolean): Promise<void>;
  /** Reload profile and contextual Bookshelf roles after setup writes. */
  refresh(): Promise<void>;
  signIn(identity: Identity): Promise<void>;
  signOut(): Promise<void>;
}
