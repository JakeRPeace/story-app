import { reportClientFailure } from '@/data/client-failure-reporting';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ReactNative from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { confirmDiscard, confirmDismissPendingCheck, confirmStartFresh } from '@/components/confirm';
import { BookshelfHeader } from '@/components/bookshelf/bookshelf-header';
import { EmptyBookshelf } from '@/components/bookshelf/empty-bookshelf';
import { RecoveredRecordingCard } from '@/components/bookshelf/recovered-recording-card';
import { StoryCard } from '@/components/bookshelf/story-card';
import { StoryTimeView } from '@/components/bookshelf/story-time-view';
import { clearAutoplayRequest } from '@/components/player/autoplay-intent';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { StoryReveal } from '@/components/ui/motion';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, FontFamily, Palette, Radii, SpacingScale, Tactile } from '@/constants/theme';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import {
  discardDraft,
  assignRecoveredRecordingReader,
  NeedsCheckError,
  PENDING_TAKE_CHECK_MESSAGE,
  PENDING_TAKE_UNSAVED_MESSAGE,
  PROTECTION_CHECK_MESSAGE,
  useAppStories,
} from '@/data';
import { resolveBookshelfCapabilities } from '@/data/bookshelf-capabilities';
import { EMPTY_SEEN_STORIES, getCachedSeenStoryIds, isStoryNewForViewer, loadSeenStoryIds } from '@/data/story-seen-state';
import {
  dismissDraftReminder,
  DRAFT_EXPIRY_COPY,
  draftExpiryDays,
  draftNotice,
  isDraftReminderDismissed,
  shouldShowDraftExpiryRow,
} from '@/data/draft-expiry-notice';
import { DevLoginPanel } from '@/components/dev/optional-dev-login';
import { addSafeAreaInset } from '@/lib/safe-area-content';

const { Platform, Pressable, ScrollView, StyleSheet, View } = ReactNative;

/** Show Stories and the Reader's active draft (A-06); draft failures log ids only. */
export function BookshelfScreen({ bookshelfId, readerId, onStoryTimeChange }: { bookshelfId: string; readerId?: string; onStoryTimeChange?: (active: boolean) => void }) {
  const insets = useSafeAreaInsets();
  const { repository: storyRepository, hydrated, getActiveDraft, listRecoveredRecordings, olderRecordingsBytes, loadError, retryLoad, recoveryNotice, dismissRecoveryNotice, recoveryPending, needsCheck, pendingStoryRemovalRepair, repairProtection, restoreOlderStories, startFreshKeepingFiles, pendingTake, pendingTakeNeedsCheck, pendingTakeWriteFailed, recoverPendingTake, dismissPendingTakeCheck, retryPendingTake, discardPendingTake } = useAppStories();
  const [showRecovery, setShowRecovery] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState('');
  const finishing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [noticeNow, setNoticeNow] = useState(() => Date.now());
  const [reminderDismissal, setReminderDismissal] = useState<{ draftId: string; dismissed: boolean } | null>(null);
  const [storyTime, setStoryTime] = useState(false);
  const [seenStories, setSeenStories] = useState<Readonly<Record<string, true>>>(EMPTY_SEEN_STORIES);
  const { session, provider: authProvider, status: authStatus, authLoadError, refresh } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session, bookshelfId), [session, bookshelfId]);
  const reader = viewer ? session?.identity : undefined;
  const bookshelf = viewer ? storyRepository.getBookshelf(bookshelfId, viewer) : undefined;
  const capabilities = resolveBookshelfCapabilities(bookshelf, viewer);
  const allStories = bookshelf && viewer ? storyRepository.listStories(bookshelf.id, viewer) : [];
  const stories = readerId && capabilities.canViewAllStories ? allStories.filter((story) => story.readerId === readerId) : allStories;
  const canUseStoryTime = Boolean(bookshelf && viewer && capabilities.canViewAllStories && !readerId && stories.length > 0);
  const storyTimeActive = storyTime && canUseStoryTime;
  const showReadersAction = capabilities.canManageReaders && isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const showRecordAction = Boolean(reader && capabilities.canRecordStory && stories.length > 0);
  const newStoryIds: Record<string, true> = {};
  if (capabilities.canViewAllStories && viewer) {
    for (const story of stories) {
      if (isStoryNewForViewer(story, viewer.id, seenStories)) newStoryIds[story.id] = true;
    }
  }
  const savedLocation = Platform.OS === 'web' ? 'in this browser' : 'on this phone';
  const restoreFailed = `We couldn’t bring back your older Stories yet. They’re still saved ${savedLocation}.`;

  const refreshBookshelf = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await retryLoad();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, retryLoad]);

  const readerPendingTake = reader && pendingTake?.readerId === reader.id ? pendingTake : null;
  const draft = reader && bookshelf ? getActiveDraft(reader.id, bookshelf.id) : undefined;
  const recovered = reader ? listRecoveredRecordings().filter((record) => record.readerId === reader.id || record.readerId === 'unknown-reader') : [];
  const olderSize = olderRecordingsBytes >= 1e9 ? `${(olderRecordingsBytes / 1e9).toFixed(1)} GB` : `${Math.round(olderRecordingsBytes / 1e6)} MB`;
  const draftId = draft?.id;

  useEffect(() => {
    if (!draftId) return;

    let active = true;
    void isDraftReminderDismissed(AsyncStorage, draftId)
      .then((dismissed) => {
        if (active) setReminderDismissal({ draftId, dismissed });
      })
      .catch(() => {
        if (active) setReminderDismissal({ draftId, dismissed: false });
      });
    return () => { active = false; };
  }, [draftId]);

  const reminderDismissed = reminderDismissal?.draftId === draftId && reminderDismissal?.dismissed === true;
  const notice = draft && reminderDismissal?.draftId === draft.id
    ? draftNotice(draft, noticeNow, {
      dismissedReminderIds: reminderDismissed ? [draft.id] : [],
      viewerIsOwner: !!reader && draft.readerId === reader.id,
      isParent: capabilities.canManage,
    })
    : null;
  const expiryDays = draft && reader && draft.readerId === reader.id && !capabilities.canManage
    ? draftExpiryDays(draft, noticeNow)
    : undefined;

  useEffect(() => {
    onStoryTimeChange?.(storyTimeActive);
    return () => onStoryTimeChange?.(false);
  }, [onStoryTimeChange, storyTimeActive]);

  // Back on the Bookshelf, a pending "Play Next Story" request no longer applies.
  useFocusEffect(
    useCallback(() => {
      clearAutoplayRequest();
      setNoticeNow(Date.now());
      if (!viewer) {
        setSeenStories(EMPTY_SEEN_STORIES);
        return;
      }
      let active = true;
      setSeenStories(getCachedSeenStoryIds(viewer.id));
      void loadSeenStoryIds(viewer.id).then((ids) => {
        if (active) setSeenStories(ids);
      }).catch(() => {});
      return () => { active = false; };
    }, [viewer]),
  );

  async function handleDiscardDraft() {
    if (!draft || finishing.current || needsCheck) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      if (await confirmDiscard()) {
        await discardDraft(draft.id);
        hapticLightImpact();
      }
    } catch (error) {
      if (!(error instanceof NeedsCheckError)) reportClientFailure({ source: 'library.local', phase: 'discardDraft', error });
      setError(!(error instanceof NeedsCheckError));
    } finally {
      finishing.current = false;
      setBusy(false);
    }
  }

  async function handleDismissDraftReminder() {
    if (!draft || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      await dismissDraftReminder(AsyncStorage, draft.id);
      setReminderDismissal({ draftId: draft.id, dismissed: true });
      hapticLightImpact();
    } catch (error) {
      reportClientFailure({ source: 'library.local', phase: 'dismissReminder', error });
      setError(true);
    } finally {
      finishing.current = false;
      setBusy(false);
    }
  }

  async function handleRecovered(id: string, discard: boolean) {
    if (!reader || finishing.current || (discard && needsCheck)) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      if (!discard || await confirmDiscard()) {
        if (discard) {
          await discardDraft(id);
          hapticLightImpact();
        } else {
          router.push({ pathname: '/record', params: { draftId: id } });
        }
      }
    } catch (error) { if (!(error instanceof NeedsCheckError)) reportClientFailure({ source: 'library.local', phase: 'recoverOrDiscardDraft', error }); setError(!(error instanceof NeedsCheckError)); }
    finally { finishing.current = false; setBusy(false); }
  }

  async function handlePending(discard: boolean) {
    if ((!readerPendingTake && !pendingTakeWriteFailed) || finishing.current || (discard && needsCheck)) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      if (discard) {
        if (await confirmDiscard()) {
          await discardPendingTake();
          hapticLightImpact();
        }
      } else {
        await retryPendingTake(bookshelf?.id);
        hapticSuccess();
      }
    } catch (error) { reportClientFailure({ source: 'library.local', phase: 'recoverRecording', error }); setError(true); }
    finally { finishing.current = false; setBusy(false); }
  }

  async function handlePendingCheck(recover: boolean) {
    if (finishing.current || (recover && (!reader || !bookshelf))) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      if (recover && reader && bookshelf) await recoverPendingTake(bookshelf.id);
      else if (await confirmDismissPendingCheck()) await dismissPendingTakeCheck();
    } catch (error) { reportClientFailure({ source: 'library.local', phase: 'recoverRecording', error }); setError(true); }
    finally { finishing.current = false; setBusy(false); }
  }

  async function handleAssignReader(id: string, readerId: string) {
    if (!reader || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    setError(false);
    try {
      await assignRecoveredRecordingReader(id, readerId);
    } catch (error) { reportClientFailure({ source: 'library.local', phase: 'recoverRecording', error }); setError(true); }
    finally { finishing.current = false; setBusy(false); }
  }

  if (storyTimeActive && bookshelf) {
    return (
      <ThemedView style={[styles.screen, styles.storyTimeScreen]}>
        <SafeAreaView style={styles.screenTransparent} edges={['left', 'right']}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              styles.storyTimeScrollContent,
              {
                paddingTop: addSafeAreaInset(SpacingScale.xl, insets.top),
                paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom),
              },
            ]}>
            <View style={[styles.content, styles.storyTimeContent]}>
              <StoryTimeView
                bookshelfId={bookshelf.id}
                childName={bookshelf.childName}
                stories={stories}
                newStoryIds={newStoryIds}
                onExit={() => setStoryTime(false)}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.screen}>
      <PaperWash />
      <SafeAreaView style={styles.screen} edges={['left', 'right']}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom) },
          ]}
          refreshControl={
            <ReactNative.RefreshControl refreshing={refreshing} onRefresh={() => void refreshBookshelf()} />
          }>
          <View style={styles.content}>
            {DevLoginPanel && authProvider === 'local' && <DevLoginPanel />}
            {needsCheck && (
              <View style={styles.protectionCard}>
                {pendingStoryRemovalRepair ? (
                  <>
                    <ThemedText>{`The removal log has ${pendingStoryRemovalRepair.validEntryIds.length} readable ${pendingStoryRemovalRepair.validEntryIds.length === 1 ? 'request' : 'requests'} and ${pendingStoryRemovalRepair.unreadableCount} unreadable ${pendingStoryRemovalRepair.unreadableCount === 1 ? 'entry' : 'entries'}. Nothing will be restored while this check is open.`}</ThemedText>
                    <ThemedText>Repair will record the readable removals, save the unreadable log entry aside, and clear this check. It won’t delete recordings.</ThemedText>
                  </>
                ) : <ThemedText>Some older recordings need a check. Nothing was deleted.</ThemedText>}
                <ThemedText>{PROTECTION_CHECK_MESSAGE}</ThemedText>
                <PlayerButton label="Repair" testID="repair-protection" disabled={busy} onPress={() => {
                  setBusy(true);
                  setError(false);
                  void repairProtection().then(() => setRestoreMessage('')).catch((error) => { reportClientFailure({ source: 'library.local', phase: 'repairProtection', error }); setError(true); }).finally(() => setBusy(false));
                }} />
              </View>
            )}
            {pendingTakeWriteFailed && (
              <View testID="bookshelf-pending-take-unsaved" style={styles.protectionCard}>
                <ThemedText>{PENDING_TAKE_UNSAVED_MESSAGE}</ThemedText>
                <PlayerButton label="Try saving again" testID="bookshelf-retry-save" disabled={busy || needsCheck || !bookshelf} onPress={() => handlePending(false)} />
                <PlayerButton label="Discard" testID="bookshelf-discard-pending" variant="destructive" disabled={busy || needsCheck} onPress={() => handlePending(true)} />
              </View>
            )}
            {pendingTakeNeedsCheck && (
              <View testID="pending-take-needs-check" style={styles.protectionCard}>
                <ThemedText>{PENDING_TAKE_CHECK_MESSAGE}</ThemedText>
                <PlayerButton label="Try to recover" testID="recover-pending-take" disabled={busy || !reader || !bookshelf} onPress={() => handlePendingCheck(true)} />
                <PlayerButton label="Dismiss" testID="dismiss-pending-check" disabled={busy} onPress={() => handlePendingCheck(false)} />
              </View>
            )}
            {!needsCheck && recoveryPending && !recoveryNotice && !showRecovery && (
              <Pressable
                testID="older-stories"
                accessibilityRole="button"
                accessibilityLabel={Platform.OS !== 'web' && olderRecordingsBytes > 0
                  ? `Older Stories. Older recordings use about ${olderSize}.`
                  : 'Older Stories'}
                accessibilityHint="Show options for older recordings"
                onPress={() => setShowRecovery(true)}
                style={styles.olderStories}>
                <ThemedText type="link">Older Stories</ThemedText>
                {Platform.OS !== 'web' && olderRecordingsBytes > 0 && <ThemedText>{`Older recordings use about ${olderSize}`}</ThemedText>}
              </Pressable>
            )}
            {!needsCheck && (recoveryNotice || (recoveryPending && showRecovery)) && (
              <View style={styles.list}>
                <ThemedText>{`Some older Stories couldn’t be shown. They’re saved ${savedLocation} and nothing was deleted.`}</ThemedText>
                <PlayerButton label="Try to restore them" testID="restore-older-stories" disabled={busy || !bookshelf} onPress={() => {
                  if (!bookshelf) return;
                  setBusy(true);
                  void restoreOlderStories(bookshelf.id).then(({ restored, unresolvedClips }) => {
                    setRestoreMessage(restored > 0
                      ? `We brought back ${restored} ${restored === 1 ? 'recording' : 'recordings'}.${unresolvedClips ? ` Some older recordings are still saved ${savedLocation}.` : ''}`
                      : restoreFailed);
                    setShowRecovery(false);
                  }).catch((error) => { reportClientFailure({ source: 'library.local', phase: 'restoreOlderStories', error }); setRestoreMessage(restoreFailed); }).finally(() => setBusy(false));
                }} />
                <PlayerButton label="Start fresh" testID="start-fresh" disabled={busy} onPress={() => {
                  void (async () => {
                    if (!await confirmStartFresh()) return;
                    setBusy(true);
                    await startFreshKeepingFiles();
                    setShowRecovery(false);
                  })().catch((error) => { reportClientFailure({ source: 'library.local', phase: 'startFresh', error }); setError(true); }).finally(() => setBusy(false));
                }} />
                <PlayerButton label="OK" testID="dismiss-recovery-notice" onPress={() => {
                  void dismissRecoveryNotice().then(() => setShowRecovery(false)).catch((error) => { reportClientFailure({ source: 'library.local', phase: 'dismissRecoveryNotice', error }); setError(true); });
                }} />
              </View>
            )}
            {!!restoreMessage && <ThemedText>{restoreMessage}</ThemedText>}
            {authLoadError || loadError ? (
              <View style={styles.list}>
                <ThemedText>{authLoadError ? 'We couldn’t load your account.' : 'We couldn’t open your saved Stories.'}</ThemedText>
                <PlayerButton
                  label="Try Again"
                  testID="retry-load"
                  onPress={() => { void (authLoadError ? refresh() : retryLoad()).catch(() => {}); }}
                />
              </View>
            ) : !hydrated || authStatus === 'loading' ? (
              <ThemedText>Opening your Bookshelf…</ThemedText>
            ) : !session ? (
              <View testID="signed-out-bookshelf" style={styles.list}>
                <ThemedText type="subtitle" accessibilityRole="header">Sign in to see this Bookshelf.</ThemedText>
                <ThemedText themeColor="textSecondary">Your Stories will appear here after you sign in.</ThemedText>
                <PlayerLinkButton href="/" label="Back to Your Library" />
              </View>
            ) : bookshelf && viewer ? (
              <>
                {canUseStoryTime && (
                  <View style={styles.modeSwitch} accessibilityRole="tablist">
                    <Pressable
                      testID="bookshelf-mode-adult"
                      accessibilityRole="button"
                      accessibilityState={{ selected: !storyTimeActive }}
                      onPress={() => setStoryTime(false)}
                      style={[styles.modeOption, !storyTimeActive && styles.modeOptionSelected]}>
                      <ThemedText type="smallBold" style={[styles.modeOptionText, !storyTimeActive && styles.modeOptionTextSelected]}>
                        Adult View
                      </ThemedText>
                    </Pressable>
                    <Pressable
                      testID="bookshelf-mode-story-time"
                      accessibilityRole="button"
                      accessibilityState={{ selected: storyTimeActive }}
                      onPress={() => setStoryTime(true)}
                      style={[styles.modeOption, storyTimeActive && styles.modeOptionSelected]}>
                      <ThemedText type="smallBold" style={[styles.modeOptionText, storyTimeActive && styles.modeOptionTextSelected]}>
                        Story Time
                      </ThemedText>
                    </Pressable>
                  </View>
                )}
                <BookshelfHeader
                  name={bookshelf.name}
                  tagline={
                    capabilities.canViewAllStories
                      ? 'Stories from loved ones'
                      : bookshelf.childName
                        ? `Your Stories for ${bookshelf.childName}`
                        : 'Your Stories on this Bookshelf'
                  }
                  childName={bookshelf.childName}
                  avatarKey={bookshelf.childAvatarKey}
                  photoPath={bookshelf.childPhotoPath}
                  onOpenSettings={
                    capabilities.canManage
                      ? () => router.push({ pathname: '/settings/child/[id]', params: { id: bookshelf.id } })
                      : undefined
                  }
                />
                {readerId && capabilities.canViewAllStories && (
                  <ThemedText type="subtitle" accessibilityRole="header">
                    {readerId === viewer.id ? 'Stories from you' : 'Stories from this Reader'}
                  </ThemedText>
                )}
                {(showReadersAction || showRecordAction) && (
                  <View style={styles.actionBar}>
                    {showReadersAction && (
                      <View style={styles.actionSlot}>
                        <PlayerLinkButton
                          href={{ pathname: '/bookshelf/[id]/readers', params: { id: bookshelf.id } }}
                          label="Readers"
                          accessibilityHint="View and manage Readers for this Bookshelf"
                          testID="bookshelf-readers"
                          variant="onMediaSecondary"
                          fullWidth
                        />
                      </View>
                    )}
                    {showRecordAction && (
                      <View style={styles.actionSlot}>
                        <PlayerLinkButton
                          href={{ pathname: '/record', params: { bookshelfId: bookshelf.id } }}
                          label="Record a Story"
                          testID="record-story"
                          variant="onMediaPrimary"
                          pill
                          fullWidth
                          disabled={!!pendingTake || pendingTakeWriteFailed}
                        />
                      </View>
                    )}
                  </View>
                )}
                {error && <ThemedText>Something went wrong. Please try again.</ThemedText>}
                {readerPendingTake && !pendingTakeWriteFailed && (
                  <View style={styles.list}>
                    <ThemedText>A recording is waiting to be saved.</ThemedText>
                    <PlayerButton label="Try saving again" testID="bookshelf-retry-save" disabled={busy} onPress={() => handlePending(false)} />
                    <PlayerButton label="Discard" testID="bookshelf-discard-pending" variant="destructive" disabled={busy || needsCheck} onPress={() => handlePending(true)} />
                  </View>
                )}
                {recovered.length > 0 && (
                  <View testID="recovered-recordings" style={styles.list}>
                    <ThemedText>Recovered recordings</ThemedText>
                    {recovered.map((record, index) => (
                      <RecoveredRecordingCard
                        key={record.id}
                        record={record}
                        number={index + 1}
                        signedInReaderId={reader?.id}
                        busy={busy}
                        discardBlocked={needsCheck}
                        onAssignReader={(readerId) => void handleAssignReader(record.id, readerId)}
                        onAdd={() => void handleRecovered(record.id, false)}
                        onDiscard={() => void handleRecovered(record.id, true)}
                      />
                    ))}
                  </View>
                )}
                {draft && !readerPendingTake && (draft.media || notice || expiryDays !== undefined) && (
                  <View testID="draft-card" style={[styles.list, styles.draftCard]}>
                    {shouldShowDraftExpiryRow(expiryDays, notice) && (
                      <ThemedText testID="draft-expiry-row">{DRAFT_EXPIRY_COPY.row(expiryDays ?? 0)}</ThemedText>
                    )}
                    {notice?.kind === 'expiry' ? (
                      <View testID="draft-expiry-notice" style={styles.draftNotice}>
                        <ThemedText accessibilityLiveRegion="polite" style={styles.draftNoticeTitle}>
                          {DRAFT_EXPIRY_COPY.banner(notice.daysLeft)}
                        </ThemedText>
                        <PlayerButton
                          label="Finish Story"
                          testID={`draft-expiry-finish-${draft.id.replace(/[^A-Za-z0-9_-]/g, '-')}`}
                          variant="onMediaSecondary"
                          disabled={busy}
                          onPress={() => router.push({ pathname: '/record', params: { bookshelfId: bookshelf.id, draftId: draft.id } })}
                        />
                      </View>
                    ) : notice?.kind === 'reminder' ? (
                      <View testID="draft-day-7-reminder" style={styles.draftNotice}>
                        <ThemedText accessibilityLiveRegion="polite" style={styles.draftNoticeTitle}>
                          You have a Story waiting to be added
                        </ThemedText>
                        <PlayerButton
                          label="Finish"
                          testID="draft-reminder-finish"
                          variant="onMediaPrimary"
                          disabled={busy}
                          onPress={() => router.push({ pathname: '/record', params: { bookshelfId: bookshelf.id } })}
                        />
                        <PlayerButton
                          label="Review"
                          testID="draft-reminder-review"
                          variant="onMediaSecondary"
                          disabled={busy}
                          onPress={() => router.push({ pathname: '/record', params: { bookshelfId: bookshelf.id } })}
                        />
                        <PlayerButton
                          label="Discard"
                          testID="draft-reminder-discard"
                          variant="destructive"
                          disabled={busy || needsCheck}
                          onPress={() => void handleDiscardDraft()}
                        />
                        <PlayerButton
                          label="Dismiss"
                          testID="draft-reminder-dismiss"
                          variant="tertiary"
                          disabled={busy}
                          onPress={() => void handleDismissDraftReminder()}
                        />
                      </View>
                    ) : (
                      <>
                        <ThemedText>Your Story is still here.</ThemedText>
                        <PlayerButton
                          label="Finish"
                          testID="draft-finish"
                          variant="onMediaPrimary"
                          disabled={busy}
                          onPress={() => router.push({ pathname: '/record', params: { bookshelfId: bookshelf.id } })}
                        />
                        <PlayerButton
                          label="Discard"
                          testID="draft-discard"
                          variant="destructive"
                          disabled={busy || needsCheck}
                          onPress={() => void handleDiscardDraft()}
                        />
                      </>
                    )}
                  </View>
                )}
                {stories.length === 0 ? (
                  <EmptyBookshelf
                    bookshelfName={bookshelf.name}
                    childName={bookshelf.childName}
                    canInvite={capabilities.canManageReaders}
                    onInvite={capabilities.canManageReaders && isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS)
                      ? () => router.push({ pathname: '/bookshelf/[id]/readers/invite', params: { id: bookshelf.id } })
                      : undefined}
                    onRecordStory={
                      reader && capabilities.canRecordStory && !pendingTake && !pendingTakeWriteFailed
                        ? () => router.push({ pathname: '/record', params: { bookshelfId: bookshelf.id } })
                        : undefined
                    }
                  />
                ) : (
                  <View style={styles.list}>
                    {stories.map((story, index) => (
                      <StoryReveal key={story.id} delay={Math.min(index * 45, 225)} distance={8} duration={300}>
                        <StoryCard
                          story={story}
                          bookshelfId={bookshelf.id}
                          showReaderAttribution={capabilities.canViewAllStories}
                          isNew={Boolean(newStoryIds[story.id])}
                        />
                      </StoryReveal>
                    ))}
                  </View>
                )}
              </>
            ) : (
              <View style={styles.list}>
                <ThemedText type="subtitle" accessibilityRole="header">We couldn’t find this Bookshelf.</ThemedText>
                <PlayerLinkButton href="/" label="Back to Your Library" testID="back-to-library" />
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.parchment,
  },
  screenTransparent: {
    flex: 1,
  },
  storyTimeScreen: {
    backgroundColor: Palette.playerChrome,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingVertical: SpacingScale.xl,
  },
  storyTimeScrollContent: {
    flexGrow: 1,
  },
  content: {
    width: '100%',
    maxWidth: BookshelfMaxWidth,
    gap: SpacingScale.xl,
  },
  storyTimeContent: {
    flexGrow: 1,
  },
  modeSwitch: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: Radii.pill,
    backgroundColor: Palette.linenInset,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
  },
  modeOption: {
    minHeight: SpacingScale.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md + 2,
    borderRadius: Radii.pill,
  },
  modeOptionSelected: {
    backgroundColor: Palette.card,
  },
  modeOptionText: {
    color: Palette.muted,
    fontSize: 13,
    lineHeight: 17,
  },
  modeOptionTextSelected: {
    color: Palette.leaf,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SpacingScale.sm + 2,
  },
  actionSlot: {
    flex: 1,
  },
  list: {
    gap: SpacingScale.cardGap,
  },
  olderStories: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
    justifyContent: 'center',
    gap: SpacingScale.xs,
  },
  protectionCard: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    backgroundColor: Palette.errorTint,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.errorInk,
    borderRadius: Radii.lg,
  },
  draftCard: {
    padding: SpacingScale.lg,
    ...Tactile?.bookplateCard,
  },
  draftNotice: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    backgroundColor: Palette.meadowTint,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.moss,
    borderRadius: Radii.lg,
  },
  draftNoticeTitle: {
    color: Palette.meadowInk,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 16,
    lineHeight: 24,
  },
  draftNoticeSubline: {
    color: Palette.muted,
    fontSize: 13.5,
    lineHeight: 20,
  },
});
