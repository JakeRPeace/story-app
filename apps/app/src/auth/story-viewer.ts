import type { Session } from '@/auth/types';
import type { StoryViewer } from '@/data/story-repository';

/**
 * Resolve Story visibility only when a signed-in identity and role are known.
 * Signed-out, loading, and role-less sessions stay viewerless for every provider.
 * Local demo identities become viewers only after an explicit development sign-in.
 */
export function resolveStoryViewer(session: Session | null, bookshelfId?: string): StoryViewer | null {
  if (session) {
    const roles = session.identity.bookshelfRoles;
    if (roles) {
      // Without a Bookshelf id, prefer Parent when membership includes both so Library counts and parent-only affordances stay correct for mixed Parent+Reader accounts; per-shelf calls still use bookshelfRoles[bookshelfId].
      const role = bookshelfId ? roles[bookshelfId]
        : Object.values(roles).includes('parent') ? 'parent'
          : Object.values(roles).includes('reader') ? 'reader' : undefined;
      return role === 'parent' || role === 'reader' ? { id: session.identity.id, role } : null;
    }
    if (bookshelfId) return null;
    const role = session.identity.role;
    if (role !== 'parent' && role !== 'reader') return null;
    return { id: session.identity.id, role };
  }

  return null;
}
