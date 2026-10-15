export type Role = 'reader' | 'parent';

export interface Identity {
  id: string;
  role: Role;
  displayName: string;
}

export interface Session {
  identity: Identity;
}

export interface AuthContextValue {
  session: Session | null;
  signIn(identity: Identity): void;
  signOut(): void;
}
