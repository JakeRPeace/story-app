import type { Session } from '@/auth/types';
import type { StoryViewer } from '@/data/story-repository';

const LOCAL_DEMO_PARENT: StoryViewer = { id: 'person-parent', role: 'parent' };

/**
 * Resolve Story visibility only when identity and role are known.
 * Remote signed-out / loading / role-less sessions stay viewerless (empty list).
 * Local fixture mode may demo as Parent when nobody is signed in.
 * Never invent Parent for remote auth (Supabase appSession does not set role).
 */
export function resolveStoryViewer(session: Session | null, provider: string): StoryViewer | null {
  if (session) {
    const role = session.identity.role;
    if (role !== 'parent' && role !== 'reader') return null;
    return { id: session.identity.id, role };
  }

  return provider === 'local' ? LOCAL_DEMO_PARENT : null;
}
