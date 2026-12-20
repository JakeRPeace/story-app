import { useCallback, useEffect, useState } from 'react';
import { Stack, router, useLocalSearchParams, useNavigation } from 'expo-router';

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
import { useAsyncLoad } from '@/hooks/use-async-load';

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
  const ownerId = session?.identity.id ?? '';
  const bookshelvesLoad = useAsyncLoad<BookshelfSummary[]>({
    enabled: access === 'parent' && Boolean(ownerId) && available,
    key: ownerId,
    load: async () => {
      const owned = await familyRepository.listOwnedBookshelves(ownerId);
      return owned.filter((shelf) => shelf.ownerId === ownerId);
    },
    errorMessage: 'We couldn’t load the Bookshelves you own. Check your connection and try again.',
  });

  const navigation = useNavigation();
  const goBackToReaders = useCallback(() => {
    const state = navigation.getState();
    const prev = state && state.index > 0 ? state.routes[state.index - 1] : undefined;
    if (prev?.name === 'bookshelf/[id]/readers' && router.canGoBack()) {
      router.back();
    } else {
      router.replace({ pathname: '/bookshelf/[id]/readers', params: { id: bookshelfId } });
    }
  }, [bookshelfId, navigation]);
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
        bookshelves={bookshelvesLoad.data ?? []}
        initialBookshelfId={bookshelfId}
        initialEmail={prefill?.email}
        initialDisplayName={prefill?.displayName}
        loadingBookshelves={bookshelvesLoad.loading}
        bookshelfError={bookshelvesLoad.error}
        onBack={goBackToReaders}
        onRetryBookshelves={() => { void bookshelvesLoad.reload(); }}
        onSend={(input) => readerInvitationRepository.send(input)}
      />
    </>
  );
}
