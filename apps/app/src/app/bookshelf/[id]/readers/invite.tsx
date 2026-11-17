import { useCallback, useEffect, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { consumeInvitePrefill, peekInvitePrefill } from '@/data/invite-prefill';
import { HeaderBackButton } from '@/components/navigation/header-back-button';
import { InviteReaderScreen } from '@/components/readers/invite-reader-screen';
import { ReadersUnavailableScreen } from '@/components/readers/readers-ui';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import type { ReadersAccess } from '@/components/readers/readers-ui';
import { familyRepository } from '@/data';
import { readerInvitationRepository } from '@/data/reader-invitation-repository';
import type { BookshelfSummary } from '@/data/story-repository';

export default function InviteReaderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { session } = useAuth();
  return <InviteReaderForBookshelf key={JSON.stringify([bookshelfId, session?.identity.id])} bookshelfId={bookshelfId} />;
}

function InviteReaderForBookshelf({ bookshelfId }: { bookshelfId: string }) {
  const { provider, session, status } = useAuth();
  const readersEnabled = isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';
  const available = readersEnabled && provider === 'supabase' && readerInvitationRepository.available;
  const [prefill] = useState(() => available ? peekInvitePrefill(bookshelfId) : undefined);
  useEffect(() => {
    if (available) consumeInvitePrefill(bookshelfId);
    return () => { consumeInvitePrefill(bookshelfId); };
  }, [available, bookshelfId]);
  const [bookshelves, setBookshelves] = useState<BookshelfSummary[]>([]);
  const [loadingBookshelves, setLoadingBookshelves] = useState(true);
  const [bookshelfError, setBookshelfError] = useState<string>();

  const loadBookshelves = useCallback(async () => {
    if (access !== 'parent' || !session || !available) {
      setLoadingBookshelves(false);
      return;
    }
    try {
      const owned = await familyRepository.listOwnedBookshelves(session.identity.id);
      setBookshelves(owned.filter((shelf) => shelf.ownerId === session.identity.id));
    } catch {
      setBookshelfError('We couldn’t load the Bookshelves you own. Check your connection and try again.');
    } finally {
      setLoadingBookshelves(false);
    }
  }, [access, available, session]);

  // `loadBookshelves` updates state after its awaited repository request completes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadBookshelves(); }, [loadBookshelves]);

  const goBackToReaders = useCallback(() => {
    router.replace({ pathname: '/bookshelf/[id]/readers', params: { id: bookshelfId } });
  }, [bookshelfId]);
  const inviteHeader = {
    title: 'Invite a Reader',
    headerBackTitle: 'Readers',
    headerLeft: () => <HeaderBackButton label="Readers" onPress={goBackToReaders} />,
  } as const;

  if (!readersEnabled) {
    return (
      <>
        <Stack.Screen options={inviteHeader} />
        <ReadersUnavailableScreen onBack={goBackToReaders} />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={inviteHeader} />
      <InviteReaderScreen
        access={access}
        available={available}
        bookshelves={bookshelves}
        initialBookshelfId={bookshelfId}
        initialEmail={prefill?.email}
        initialDisplayName={prefill?.displayName}
        loadingBookshelves={loadingBookshelves}
        bookshelfError={bookshelfError}
        onBack={goBackToReaders}
        onRetryBookshelves={() => { setLoadingBookshelves(true); setBookshelfError(undefined); void loadBookshelves(); }}
        onSend={(input) => readerInvitationRepository.send(input)}
      />
    </>
  );
}
