import { useCallback, useEffect, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ReadersScreen } from '@/components/readers/readers-screen';
import type { ReadersAccess } from '@/components/readers/readers-ui';
import { readerInvitationRepository, type ReaderInvitation } from '@/data/reader-invitation-repository';

export default function ReadersRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { provider, session, status } = useAuth();
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';
  const available = provider === 'supabase' && readerInvitationRepository.available;
  const [readers, setReaders] = useState<ReaderInvitation[]>([]);
  const [loading, setLoading] = useState(access === 'parent' && available);
  const [error, setError] = useState<string>();

  const loadReaders = useCallback(async () => {
    if (access !== 'parent' || !available) {
      setLoading(false);
      return;
    }
    try {
      setReaders(await readerInvitationRepository.listForBookshelf(bookshelfId));
    } catch {
      setError('Check your connection, then try again. No access was changed.');
    } finally {
      setLoading(false);
    }
  }, [access, available, bookshelfId]);

  // `loadReaders` updates state after its awaited repository request completes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadReaders(); }, [loadReaders]);

  async function runAction(action: () => Promise<void>) {
    setLoading(true);
    setError(undefined);
    try {
      await action();
      await loadReaders();
    } catch (actionError) {
      setError(actionError instanceof Error
        ? actionError.message
        : 'We couldn’t update Reader access. No access was changed. Try again.');
      setLoading(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Readers', headerBackTitle: 'Bookshelf' }} />
      <ReadersScreen
        access={access}
        available={available}
        readers={readers}
        loading={loading}
        error={error}
        onBack={() => router.replace({ pathname: '/bookshelf/[id]', params: { id: bookshelfId } })}
        onInvite={() => router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelfId } })}
        onRetry={() => { setLoading(true); setError(undefined); void loadReaders(); }}
        onCancel={(invitation) => void runAction(() => readerInvitationRepository.cancel(invitation.id))}
        onResend={(invitation) => void runAction(() => invitation.status === 'removed'
          ? readerInvitationRepository.send({ email: invitation.email, displayName: invitation.displayName, bookshelfIds: [bookshelfId] })
          : readerInvitationRepository.resend(invitation.id))}
        onRemove={(invitation) => invitation.readerId && void runAction(() => readerInvitationRepository.removeReader(bookshelfId, invitation.readerId!))}
        onViewStories={(invitation) => invitation.readerId && router.push({
          pathname: '/bookshelf/[id]',
          params: { id: bookshelfId, readerId: invitation.readerId },
        })}
      />
    </>
  );
}
