import type { Identity, Role } from '@/auth/types';
import { people } from '@/fixtures/family';

function fixtureIdentity(id: string, role: Role): Identity {
  const person = people.find((person) => person.id === id);
  if (!person) throw new Error(`Missing test user fixture: ${id}`);
  return { id: person.id, displayName: person.displayName, role };
}

export const devIdentities: readonly Identity[] = __DEV__
  ? [
      fixtureIdentity('person-grandma', 'reader'),
      fixtureIdentity('person-parent', 'parent'),
    ]
  : [];
