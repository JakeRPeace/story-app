import { createContext, useContext, useState, type PropsWithChildren } from 'react';

import type { AuthContextValue, Session } from '@/auth/types';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Real email magic link auth (decision A-03) replaces the implementation behind
// this same interface without screens changing.
export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);

  return (
    <AuthContext.Provider
      value={{
        session,
        // TODO(A-03): signIn must validate the identity/credentials before production auth lands.
        signIn: (identity) => setSession({ identity }),
        signOut: () => setSession(null),
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used within AuthProvider');
  return auth;
}
