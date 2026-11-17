import { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { setInvitePrefill } from '@/data/invite-prefill';
import { HeaderBackButton } from '@/components/navigation/header-back-button';
import { ReadersScreen } from '@/components/readers/readers-screen';
import { ReadersUnavailableScreen } from '@/components/readers/readers-ui';
import { isReaderListLoading, isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import type { ReadersAccess } from '@/components/readers/readers-ui';
import { storyRepository } from '@/data';
import { readerInvitationRepository, type ReaderInvitation } from '@/data/reader-invitation-repository';

export default function ReadersRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { provider, session, status } = useAuth();
  const readersEnabled = isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';
  const available = readersEnabled && provider === 'supabase' && readerInvitationRepository.available;
  const [readerList, setReaderList] = useState<{ bookshelfId: string; rows: ReaderInvitation[] }>();
  const currentShelf = useRef(bookshelfId);
  const requestVersion = useRef(0);
  useEffect(() => {
    currentShelf.current = bookshelfId;
    return () => { requestVersion.current += 1; };
  }, [bookshelfId]);
  const readers = readerList?.bookshelfId === bookshelfId ? readerList.rows : [];
  const [loading, setLoading] = useState(access === 'parent' && available);
  const [error, setError] = useState<string>();
  const [failedBookshelfId, setFailedBookshelfId] = useState<string>();
  const listLoadFailed = Boolean(bookshelfId) && failedBookshelfId === bookshelfId;
  const listLoading = isReaderListLoading(loading, access, available, bookshelfId, readerList?.bookshelfId, listLoadFailed);
  const [successMessage, setSuccessMessage] = useState<string>();

  const [childContext, setChildContext] = useState<{ bookshelfId: string; viewerId: string; name?: string }>();
  const viewerId = viewer?.id;
  const viewerRole = viewer?.role;
  useEffect(() => {
    let cancelled = false;
    if (!readersEnabled || !viewerId || viewerRole !== 'parent' || !bookshelfId) return;
    // Best-effort: the child's name personalizes copy; on failure the neutral wording stays.
    Promise.resolve(storyRepository.getBookshelf(bookshelfId, { id: viewerId, role: viewerRole }))
      .then((shelf) => { if (!cancelled) setChildContext({ bookshelfId, viewerId, name: shelf?.childName }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [bookshelfId, viewerId, viewerRole, readersEnabled]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(undefined), 3_000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const loadReaders = useCallback(async () => {
    if (access !== 'parent' || !available) {
      setLoading(false);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError(undefined);
    setFailedBookshelfId(undefined);
    try {
      const rows = await readerInvitationRepository.listForBookshelf(bookshelfId);
      if (currentShelf.current !== bookshelfId || version !== requestVersion.current) return;
      setReaderList({ bookshelfId, rows });
      setError(undefined);
      setFailedBookshelfId(undefined);
    } catch {
      if (currentShelf.current !== bookshelfId || version !== requestVersion.current) return;
      setError('Check your connection, then try again. No access was changed.');
      setFailedBookshelfId(bookshelfId);
    } finally {
      if (currentShelf.current === bookshelfId && version === requestVersion.current) setLoading(false);
    }
  }, [access, available, bookshelfId]);

  // `loadReaders` updates state after its awaited repository request completes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadReaders(); }, [loadReaders]);

  async function runAction(action: () => Promise<void>, success?: string) {
    setLoading(true);
    setError(undefined);
    setFailedBookshelfId(undefined);
    setSuccessMessage(undefined);
    try {
      await action();
      if (success) setSuccessMessage(success);
      await loadReaders();
    } catch (actionError) {
      setError(actionError instanceof Error
        ? actionError.message
        : 'We couldn’t update Reader access. No access was changed. Try again.');
      setFailedBookshelfId(undefined);
      setLoading(false);
    }
  }

  const goBackToBookshelf = useCallback(() => {
    router.replace({ pathname: '/bookshelf/[id]', params: { id: bookshelfId } });
  }, [bookshelfId]);
  const readersHeader = {
    title: 'Readers',
    headerBackTitle: 'Bookshelf',
    headerLeft: () => <HeaderBackButton label="Bookshelf" onPress={goBackToBookshelf} />,
  } as const;

  if (!readersEnabled) {
    return (
      <>
        <Stack.Screen options={readersHeader} />
        <ReadersUnavailableScreen onBack={goBackToBookshelf} />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={readersHeader} />
      <ReadersScreen
        childName={viewerRole === 'parent' && childContext?.bookshelfId === bookshelfId && childContext.viewerId === viewerId ? childContext.name : undefined}
        access={access}
        available={available}
        readers={readers}
        loading={listLoading}
        error={error}
        canRetryListLoad={listLoadFailed}
        successMessage={successMessage}
        onBack={goBackToBookshelf}
        onInvite={() => router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelfId } })}
        onRetry={() => { setLoading(true); setError(undefined); setFailedBookshelfId(undefined); void loadReaders(); }}
        onCancel={(invitation) => void runAction(() => readerInvitationRepository.cancel(invitation.id))}
        onResend={(invitation) => void runAction(() => readerInvitationRepository.resend(invitation.id), 'Invitation sent again.')}
        onInviteAgain={(invitation) => {
          if (!available || access !== 'parent' || loading || readerList?.bookshelfId !== bookshelfId || !readerList.rows.includes(invitation)) return;
          setInvitePrefill({ bookshelfId, email: invitation.email, displayName: invitation.displayName });
          router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelfId } });
        }}
        onRemove={(invitation) => invitation.readerId && void runAction(() => readerInvitationRepository.removeReader(bookshelfId, invitation.readerId!))}
        onViewStories={(invitation) => invitation.readerId && router.push({
          pathname: '/bookshelf/[id]',
          params: { id: bookshelfId, readerId: invitation.readerId },
        })}
      />
    </>
  );
}
