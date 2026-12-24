import { useCallback, useEffect, useState } from 'react';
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
import { useAsyncLoad } from '@/hooks/use-async-load';
import { shareBookshelfInviteLink } from '@/lib/share-bookshelf-invite-link';

export default function ReadersRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookshelfId = typeof id === 'string' ? id : '';
  const { provider, session, status } = useAuth();
  const readersEnabled = isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const viewer = resolveStoryViewer(session, bookshelfId);
  const access: ReadersAccess = status === 'loading' ? 'loading' : viewer?.role === 'parent' ? 'parent' : 'restricted';
  const available = readersEnabled && provider === 'supabase' && readerInvitationRepository.available;
  const readersLoad = useAsyncLoad<ReaderInvitation[]>({
    enabled: access === 'parent' && available,
    key: bookshelfId,
    load: () => readerInvitationRepository.listForBookshelf(bookshelfId),
    errorMessage: 'Check your connection, then try again. No access was changed.',
  });
  const readers = readersLoad.data ?? [];
  const [actionBusy, setActionBusy] = useState(false);
  const [sharingLink, setSharingLink] = useState(false);
  const [actionErrorState, setActionErrorState] = useState<{ bookshelfId: string; message: string }>();
  const actionError = actionErrorState?.bookshelfId === bookshelfId ? actionErrorState.message : undefined;
  const listLoadFailed = Boolean(bookshelfId) && !actionError && readersLoad.failed;
  const loading = actionBusy || readersLoad.loading;
  const listLoading = isReaderListLoading(loading, access, available, bookshelfId, readersLoad.loadedKey, listLoadFailed);
  const error = actionError ?? readersLoad.error;
  const [successMessage, setSuccessMessage] = useState<string>();

  const [childContext, setChildContext] = useState<{ bookshelfId: string; viewerId: string; name?: string }>();
  const [ownerStoryCount, setOwnerStoryCount] = useState<{ bookshelfId: string; viewerId: string; count: number }>();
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
    let cancelled = false;
    if (!readersEnabled || !viewerId || viewerRole !== 'parent' || !bookshelfId || typeof storyRepository.listStories !== 'function') return;
    Promise.resolve(storyRepository.listStories(bookshelfId, { id: viewerId, role: viewerRole }))
      .then((stories) => {
        if (!cancelled && Array.isArray(stories)) {
          setOwnerStoryCount({
            bookshelfId,
            viewerId,
            count: stories.filter((story) => story.readerId === viewerId).length,
          });
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [bookshelfId, viewerId, viewerRole, readersEnabled]);

  const ownerReader = access === 'parent' && viewerId && session?.identity
    ? {
      id: viewerId,
      displayName: session.identity.displayName?.trim() || 'You',
      storyCount: ownerStoryCount?.bookshelfId === bookshelfId && ownerStoryCount.viewerId === viewerId
        ? ownerStoryCount.count
        : 0,
    }
    : undefined;

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(undefined), 3_000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  async function runAction(action: () => Promise<void>, success?: string) {
    setActionBusy(true);
    setActionErrorState(undefined);
    setSuccessMessage(undefined);
    try {
      await action();
      if (success) setSuccessMessage(success);
      await readersLoad.reload();
    } catch (cause) {
      setActionErrorState({
        bookshelfId,
        message: cause instanceof Error
          ? cause.message
          : 'We couldn’t update Reader access. No access was changed. Try again.',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleShareLink() {
    if (!available || access !== 'parent' || !bookshelfId || sharingLink) return;
    setSharingLink(true);
    setActionErrorState(undefined);
    setSuccessMessage(undefined);
    try {
      const result = await shareBookshelfInviteLink(bookshelfId);
      await readersLoad.reload();
      if (result.error) setActionErrorState({ bookshelfId, message: result.error });
      else if (result.message) setSuccessMessage(result.message);
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setActionErrorState({
        bookshelfId,
        message: cause instanceof Error
          ? cause.message
          : 'The invite link could not be created. No access changed.',
      });
    } finally {
      setSharingLink(false);
    }
  }

  const goBackToBookshelf = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/bookshelf/[id]', params: { id: bookshelfId } });
  }, [bookshelfId]);
  const readersHeader = {
    title: 'Readers',
    headerBackTitle: 'Bookshelf',
    animationTypeForReplace: 'pop',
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
        ownerReader={ownerReader}
        onViewOwnerStories={() => viewerId && router.push({
          pathname: '/bookshelf/[id]',
          params: { id: bookshelfId, readerId: viewerId },
        })}
        loading={listLoading}
        error={error}
        canRetryListLoad={listLoadFailed}
        successMessage={successMessage}
        onBack={goBackToBookshelf}
        onInvite={() => router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelfId } })}
        onShareLink={() => void handleShareLink()}
        sharingLink={sharingLink}
        onRetry={() => { setActionErrorState(undefined); void readersLoad.reload(); }}
        onCancel={(invitation) => void runAction(() => readerInvitationRepository.cancel(invitation.id))}
        onResend={(invitation) => void runAction(() => readerInvitationRepository.resend(invitation.id), 'Invitation sent again.')}
        onInviteAgain={(invitation) => {
          if (!available || access !== 'parent' || loading || readersLoad.loadedKey !== bookshelfId || !readers.includes(invitation)) return;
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
