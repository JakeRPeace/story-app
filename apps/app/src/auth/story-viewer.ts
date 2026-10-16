import type { Session } from '@/auth/types';
import type { StoryViewer } from '@/data/story-repository';

/**
 * Resolve Story visibility only when a signed-in identity and role are known.
 * Signed-out, loading, and role-less sessions stay viewerless for every provider.
 * Local demo identities become viewers only after an explicit development sign-in.
 */
export function resolveStoryViewer(session: Session | null, _provider: string): StoryViewer | null {
  if (session) {
    const role = session.identity.role;
    if (role !== 'parent' && role !== 'reader') return null;
    return { id: session.identity.id, role };
  }

  return null;
}
