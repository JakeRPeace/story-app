import type { Identity, Role } from '@/auth/types';
import { people } from '@/fixtures/family';
function fixtureIdentity(id: string, role: Role): Identity {
  const person = people.find((person) => person.id === id);
  if (!person) throw new Error(`Missing test user fixture: ${id}`);
  return { id: person.id, displayName: person.displayName, role };
}

// Inline gate: this module is only required when DevLogin is kept in the bundle.
export const devIdentities: readonly Identity[] =
  (__DEV__ || process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local')
    ? [
        fixtureIdentity('person-grandma', 'reader'),
        fixtureIdentity('person-parent', 'parent'),
      ]
    : [];
