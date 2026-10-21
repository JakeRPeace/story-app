import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { InviteReaderScreen } from '@/components/readers/invite-reader-screen';
import type { ReadersAccess } from '@/components/readers/readers-ui';

export default function InviteReaderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { session, status } = useAuth();
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';

  return (
    <>
      <Stack.Screen options={{ title: 'Invite a Reader', headerBackTitle: 'Readers' }} />
      <InviteReaderScreen
        access={access}
        onBack={() => router.replace({ pathname: '/bookshelf/[id]/readers', params: { id: bookshelfId } })}
      />
    </>
  );
}
