import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ReadersScreen } from '@/components/readers/readers-screen';
import type { ReadersAccess } from '@/components/readers/readers-ui';

export default function ReadersRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { session, status } = useAuth();
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';

  return (
    <>
      <Stack.Screen options={{ title: 'Readers', headerBackTitle: 'Bookshelf' }} />
      <ReadersScreen
        access={access}
        onBack={() => router.replace({ pathname: '/bookshelf/[id]', params: { id: bookshelfId } })}
        onInvite={() => router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelfId } })}
      />
    </>
  );
}
