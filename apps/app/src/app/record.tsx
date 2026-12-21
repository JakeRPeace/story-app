import { reportClientFailure } from '@/data/client-failure-reporting';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { confirmDiscard, confirmLeaveRecording, confirmRecordAgain } from '@/components/confirm';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { CameraRecorder, type CameraRecorderHandle } from '@/components/record/camera-recorder';
import { DraftReview } from '@/components/record/draft-review';
import { BookshelfPicker } from '@/components/record/bookshelf-picker';
import { StorySelection, type RecordingSelection } from '@/components/record/story-selection';
import {
  canPublishToBookshelves,
  filterActiveReaderBookshelves,
  initialBookshelfSelection,
  primaryBookshelfId,
  restoreBookshelfSelection,
  shouldShowBookshelfPicker,
  toggleBookshelfSelection,
} from '@/components/record/bookshelf-picker-state';
import { ThemedText } from '@/components/themed-text';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { PaperWash } from '@/components/ui/paper-wash';
import { APP_NAME } from '@/constants/brand';
import { BookshelfMaxWidth, Palette, Radii, SpacingScale, Tactile } from '@/constants/theme';
import { addSafeAreaInset } from '@/lib/safe-area-content';
import {
  createDraft,
  saveDraftClip,
  saveDraftTitle,
  saveDraftBookshelfSelection,
  saveDraftStorySelection,
  submitDraft,
  discardDraft,
  getDraftPlaybackSource,
  NeedsCheckError,
  PENDING_TAKE_UNSAVED_MESSAGE,
  PROTECTION_CHECK_MESSAGE,
  useAppStories,
  type DraftStorySelection,
  type StoryUploadProgress,
} from '@/data';
import { resolveRecordingBookshelf } from '@/data/story-repository';
import type { StoryType } from '@/domain/types';

function toDraftStorySelection(selection: RecordingSelection): DraftStorySelection {
  if (selection.type === 'book-reading') {
    return {
      type: 'book-reading',
      book: {
        title: selection.book?.title ?? 'Book',
        source: selection.book?.source ?? 'manual',
        ...(selection.book?.author ? { author: selection.book.author } : {}),
        ...(selection.book?.coverUrl ? { coverUrl: selection.book.coverUrl } : {}),
        ...(selection.book?.bookId ? { bookId: selection.book.bookId } : {}),
      },
    };
  }
  return {
    type: 'personal',
    ...(selection.prompt ? { prompt: selection.prompt } : {}),
  };
}

function fromDraftStorySelection(selection: DraftStorySelection): RecordingSelection {
  if (selection.type === 'book-reading') {
    return {
      type: 'book-reading',
      ...(selection.book ? { book: selection.book } : {}),
    };
  }
  return {
    type: 'personal',
    ...(selection.prompt ? { prompt: selection.prompt } : {}),
  };
}

/** Record or finish the Reader's active draft under A-06's local persistence rules. */
export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const { repository, hydrated, getActiveDraft, listRecoveredRecordings, pendingTake, pendingTakeWriteFailed, retryPendingTake, discardPendingTake, needsCheck } = useAppStories();
  const { session } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const reader = viewer ? session?.identity : undefined;
  const { bookshelfId: requestedBookshelfId, type: storyTypeParam, draftId } = useLocalSearchParams<{ bookshelfId?: string | string[]; type?: StoryType; draftId?: string }>();
  const requestedParam = Array.isArray(requestedBookshelfId) ? requestedBookshelfId[0] : requestedBookshelfId;
  const requestedId = typeof requestedParam === 'string' ? requestedParam.trim() || undefined : undefined;
  const bookshelfOptions = useMemo(() => viewer
    ? filterActiveReaderBookshelves(repository.listBookshelves(viewer))
    : [], [repository, viewer]);
  const initialChoice = resolveRecordingBookshelf(bookshelfOptions, requestedId);
  const [bookshelfSelection, setBookshelfSelection] = useState<{ draftId: string; bookshelfIds: string[] }>();
  const selectedBookshelf = requestedId
    ? initialChoice.kind === 'selected' ? initialChoice.bookshelf : undefined
    : bookshelfOptions[0];
  const initialBookshelfIds = initialBookshelfSelection(bookshelfOptions, requestedId);
  const unavailableBookshelf = !!requestedId && initialChoice.kind === 'unavailable';
  const recoveredDraft = reader && draftId ? listRecoveredRecordings().find((item) => item.id === draftId && item.readerId === reader.id) : undefined;
  const draft = recoveredDraft ?? (reader && selectedBookshelf ? getActiveDraft(reader.id, requestedId ? selectedBookshelf.id : undefined) : undefined);
  const persistedBookshelfIds = draft
    ? bookshelfSelection?.draftId === draft.id
      ? bookshelfSelection.bookshelfIds
      : draft.selectedBookshelfIds
    : undefined;
  const selectedBookshelfIds = useMemo(() => draft
    ? restoreBookshelfSelection(
      persistedBookshelfIds,
      bookshelfOptions,
      draft.bookshelfId,
      draft.reservedBookshelfId,
    )
    : [], [draft, persistedBookshelfIds, bookshelfOptions]);
  const canPublishSelectedBookshelves = !!draft && canPublishToBookshelves(
    selectedBookshelfIds,
    bookshelfOptions,
    draft.reservedBookshelfId,
  );
  const primarySelectedBookshelfId = draft
    ? primaryBookshelfId(selectedBookshelfIds, draft.bookshelfId, bookshelfOptions, draft.reservedBookshelfId)
    : undefined;
  const readerPendingTake = reader && pendingTake?.readerId === reader.id ? pendingTake : null;
  const headerHeight = useHeaderHeight();
  const [draftNote, setDraftNote] = useState<{ draftId: string; value: string }>();
  const [draftTitle, setDraftTitle] = useState<{ draftId: string; value: string }>();
  const [recordingSelection, setRecordingSelection] = useState<RecordingSelection>();
  const [editingSelection, setEditingSelection] = useState(false);
  const note = draftNote && draftNote.draftId === draft?.id ? draftNote.value : draft?.note ?? '';
  const title = draftTitle && draftTitle.draftId === draft?.id ? draftTitle.value : draft?.title ?? '';
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<StoryUploadProgress>();
  const [cameraBusy, setCameraBusy] = useState(false);
  const [error, setError] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [replacementId, setReplacementId] = useState<string>();
  const newTake = !!replacementId && replacementId === draft?.id;
  const [interruptedReview, setInterruptedReview] = useState(false);
  const [captureActive, setCaptureActive] = useState(false);
  const [allowRemoval, setAllowRemoval] = useState(false);
  const pending = useRef(false);
  const mountedRef = useRef(true);
  const recorderRef = useRef<CameraRecorderHandle>(null);
  const promptOpenRef = useRef(false);
  const routeStoryType = storyTypeParam === 'book-reading' || storyTypeParam === 'personal' ? storyTypeParam : undefined;
  const hasTake = !!draft?.media;
  // Deep-link type wins over a conflicting saved selection until a take exists.
  const draftStorySelection = draft?.storySelection
    && (!routeStoryType || draft.storySelection.type === routeStoryType || hasTake)
    ? fromDraftStorySelection(draft.storySelection)
    : undefined;
  const activeSelection = recordingSelection ?? (editingSelection && !hasTake ? undefined : draftStorySelection);
  const storyType = activeSelection?.type ?? routeStoryType;
  const showStorySelection = !hasTake && !activeSelection
    && !readerPendingTake && !pendingTakeWriteFailed && !newTake;

  useEffect(() => {
    if (!reader || !draft || persistedBookshelfIds === undefined) return;
    if (JSON.stringify(persistedBookshelfIds) === JSON.stringify(selectedBookshelfIds)) return;
    void saveDraftBookshelfSelection(draft.id, reader.id, selectedBookshelfIds).then(() => {
      if (!mountedRef.current) return;
      setBookshelfSelection((current) => current?.draftId === draft.id
        && JSON.stringify(current.bookshelfIds) === JSON.stringify(persistedBookshelfIds)
        ? undefined
        : current);
    }).catch((error) => {
      reportClientFailure({ source: 'recording', phase: 'saveDraft', error });
      if (mountedRef.current) setError(true);
    });
  }, [draft, reader, persistedBookshelfIds, selectedBookshelfIds, bookshelfSelection]);

  // Deep-link type wins: align a conflicting empty-draft selection when the link is Personal.
  useEffect(() => {
    if (!reader || !draft || hasTake || routeStoryType !== 'personal') return;
    if (!draft.storySelection || draft.storySelection.type === 'personal') return;
    void saveDraftStorySelection(draft.id, reader.id, { type: 'personal' }).catch((error) => {
      reportClientFailure({ source: 'recording', phase: 'saveDraft', error });
      if (mountedRef.current) setError(true);
    });
  }, [reader, draft, hasTake, routeStoryType]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // SDK 58: beforeRemove is gone; usePreventRemove covers gesture, header, and Android back.
  usePreventRemove(captureActive && !allowRemoval, ({ repeat }) => {
    if (promptOpenRef.current) return;
    promptOpenRef.current = true;
    void (async () => {
      try {
        if (!await confirmLeaveRecording()) return;
        if (!await confirmDiscard()) return;
        await recorderRef.current?.discardAndWait();
        setAllowRemoval(true);
        repeat();
      } catch (error) {
        reportClientFailure({ source: 'recording', phase: 'discardAndLeave', error });
        if (mountedRef.current) setError(true);
      } finally {
        promptOpenRef.current = false;
      }
    })();
  });

  async function act(operation: () => Promise<void>) {
    if (pending.current || !mountedRef.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    setTooLong(false);
    try {
      await operation();
    } catch (caught) {
      if (!(caught instanceof NeedsCheckError)) reportClientFailure({ source: 'recording', phase: caught && typeof caught === 'object' && 'phase' in caught && typeof caught.phase === 'string' ? caught.phase : 'saveOrUpload', error: caught });
      if (mountedRef.current) {
        setError(!(caught instanceof NeedsCheckError));
        // Mirrors STORY_MEDIA_TOO_LONG_MESSAGE from data/story-media (camera upload over the hosted limits).
        setTooLong(caught instanceof Error && caught.message === 'This Story is too long to add right now.');
      }
    } finally {
      pending.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  const review = draft?.media ? (
    <>
      <DraftReview
        source={getDraftPlaybackSource(draft.id)}
        listenerName={selectedBookshelfIds.length === 1 ? bookshelfOptions.find((shelf) => shelf.id === selectedBookshelfIds[0])?.childName : undefined}
        title={title}
        onChangeTitle={(value) => {
          setDraftTitle({ draftId: draft.id, value });
          setError(false);
          if (reader) {
            void saveDraftTitle(draft.id, reader.id, value).catch((error) => {
              reportClientFailure({ source: 'recording', phase: 'saveDraftTitle', error });
              if (mountedRef.current) setError(true);
            });
          }
        }}
        note={note}
        onChangeNote={(value) => setDraftNote({ draftId: draft.id, value })}
        busy={busy}
      />
      {shouldShowBookshelfPicker(bookshelfOptions) && (
        <BookshelfPicker
          bookshelves={bookshelfOptions}
          selectedBookshelfIds={selectedBookshelfIds}
          reservedBookshelfId={draft.reservedBookshelfId}
          disabled={busy}
          onToggle={(bookshelfId) => {
            const next = toggleBookshelfSelection(
              selectedBookshelfIds,
              bookshelfId,
              bookshelfOptions,
              draft.reservedBookshelfId,
            );
            const optimistic = { draftId: draft.id, bookshelfIds: next };
            setBookshelfSelection(optimistic);
            return saveDraftBookshelfSelection(draft.id, draft.readerId, next).then(() => {
              if (!mountedRef.current) return;
              setBookshelfSelection((current) => current === optimistic ? undefined : current);
            }).catch((error) => {
              reportClientFailure({ source: 'recording', phase: 'saveBookshelfSelection', error });
              if (mountedRef.current) setError(true);
            });
          }}
        />
      )}
      <ThemedText type={interruptedReview ? 'subtitle' : 'default'}>
        {interruptedReview
          ? 'Your Story is still here.'
          : Platform.OS === 'web'
            ? 'Your sample Story is ready to finish.'
            : 'Your Story is saved on this phone.'}
      </ThemedText>
      {submitting ? (() => {
        const uploadPct = uploadProgress?.stage === 'uploading'
          ? Math.round(Math.min(1, Math.max(0, uploadProgress.fraction)) * 100)
          : 0;
        const barPercent = uploadProgress?.stage === 'uploading'
          ? Math.round(5 + Math.min(1, Math.max(0, uploadProgress.fraction)) * 80)
          : uploadProgress?.stage === 'processing'
            ? 92
            : uploadProgress?.stage === 'finalizing'
              ? 97
              : 6;
        const stageLabel = uploadProgress?.stage === 'uploading'
          ? (uploadProgress.segmentCount > 1
            ? `Uploading part ${uploadProgress.segmentIndex + 1} of ${uploadProgress.segmentCount} — ${uploadPct}%`
            : `Uploading your Story — ${uploadPct}%`)
          : uploadProgress?.stage === 'processing'
            ? 'Processing your video… Almost on the Bookshelf.'
            : uploadProgress?.stage === 'finalizing'
              ? 'Placing your Story on the Bookshelf…'
              : 'Preparing your Story…';
        return (
          <NoticeBanner tone="info" testID="story-adding-status">
            <View style={styles.submittingWrap}>
              <View style={styles.submittingRow}>
                <ActivityIndicator size="small" color={Palette.moss} />
                <ThemedText type="smallBold" style={styles.submittingText}>
                  {stageLabel}
                </ThemedText>
              </View>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: barPercent }}>
                <View style={[styles.progressFill, { width: `${barPercent}%` }]} />
              </View>
              <ThemedText type="small" style={styles.submittingHint}>
                Keep {APP_NAME} open until it’s on the Bookshelf.
              </ThemedText>
            </View>
          </NoticeBanner>
        );
      })() : null}
      <PlayerButton
        label={submitting
          ? 'Adding Story…'
          : selectedBookshelfIds.length > 1
            ? `Add to ${selectedBookshelfIds.length} Bookshelves`
            : bookshelfOptions.find((shelf) => shelf.id === selectedBookshelfIds[0])
              ? `Add to ${bookshelfOptions.find((shelf) => shelf.id === selectedBookshelfIds[0])!.name}`
              : 'Add Story'}
        testID="finish-story"
        variant="onMediaPrimary"
        disabled={busy || !canPublishSelectedBookshelves || !primarySelectedBookshelfId}
        onPress={() => act(async () => {
          Keyboard.dismiss();
          setSubmitting(true);
          setUploadProgress({ stage: 'preparing' });
          try {
            const published = await submitDraft(draft.id, reader?.id, {
              note: note.trim() || undefined,
              title: title.trim() || undefined,
              bookshelfIds: selectedBookshelfIds,
              primaryBookshelfId: primarySelectedBookshelfId,
              onProgress: (next) => {
                if (mountedRef.current) setUploadProgress(next);
              },
            });
            if (!mountedRef.current) return;
            setDraftNote(undefined);
            setDraftTitle(undefined);
            hapticSuccess();
            const destinationBookshelfId = primarySelectedBookshelfId &&
              published.linkedBookshelfIds.includes(primarySelectedBookshelfId)
              ? primarySelectedBookshelfId
              : published.linkedBookshelfIds[0];
            if (destinationBookshelfId) {
              router.replace({ pathname: '/story/[id]', params: { id: published.storyId, bookshelfId: destinationBookshelfId } });
            } else {
              router.replace('/');
            }
          } finally {
            if (mountedRef.current) {
              setSubmitting(false);
              setUploadProgress(undefined);
            }
          }
        })}
      />
      <PlayerButton
        label="Record Again"
        testID="record-again"
        disabled={busy || !selectedBookshelf || needsCheck}
        onPress={() => act(async () => {
          if (!selectedBookshelf || needsCheck) return;
          if (await confirmRecordAgain() && mountedRef.current) {
            Keyboard.dismiss();
            setInterruptedReview(false);
            setReplacementId(draft.id);
          }
        })}
      />
      <PlayerButton
        label="Discard"
        testID="discard-story"
        variant="destructive"
        disabled={busy || needsCheck}
        onPress={() => act(async () => {
          if (needsCheck || !await confirmDiscard() || !mountedRef.current) return;
          await discardDraft(draft.id);
          setDraftNote(undefined);
          setDraftTitle(undefined);
          Keyboard.dismiss();
          hapticLightImpact();
          router.replace(selectedBookshelf
            ? { pathname: '/bookshelf/[id]', params: { id: selectedBookshelf.id } }
            : '/');
        })}
      />
    </>
  ) : null;
  // Keep the gate inline so Metro strips sample clip from hosted production exports.
  const sampleClipButton = (__DEV__ || process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local') ? (
    <PlayerButton
      label="Use sample clip"
      testID="use-sample-clip"
      variant="onMediaSecondary"
      disabled={busy || cameraBusy || needsCheck}
      onPress={() => void act(async () => {
        if (needsCheck || !reader || !selectedBookshelf) return;
        const created = await createDraft(
          reader.id,
          draft?.bookshelfId ?? selectedBookshelf.id,
          {
            reuseExistingDraft: newTake,
            replacementDraftId: replacementId,
            selectedBookshelfIds: initialBookshelfIds,
            ...(activeSelection ? { storySelection: toDraftStorySelection(activeSelection) } : {}),
          },
        );
        await saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 12000);
        setInterruptedReview(false);
        setReplacementId(undefined);
      })}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <PaperWash />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={headerHeight}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
          <View style={styles.inner}>
          {!hydrated ? (
            <ThemedText>Opening your Bookshelves…</ThemedText>
          ) : !reader ? (
            <ThemedText>Sign in to record a Story.</ThemedText>
          ) : unavailableBookshelf ? (
            <View style={styles.messageCard}>
              <ThemedText type="subtitle" accessibilityRole="header">We couldn’t find this Bookshelf.</ThemedText>
              <PlayerLinkButton href="/" label="Back to Your Library" />
            </View>
          ) : !selectedBookshelf ? (
            <ThemedText>You do not have a Bookshelf to record to yet.</ThemedText>
          ) : (
            <>
              {needsCheck && <ThemedText>{PROTECTION_CHECK_MESSAGE}</ThemedText>}
              {pendingTakeWriteFailed && (
                <>
                  <ThemedText testID="pending-take-unsaved">{PENDING_TAKE_UNSAVED_MESSAGE}</ThemedText>
                  {!cameraBusy && (
                    <>
                      <PlayerButton label="Try saving again" disabled={busy || needsCheck} onPress={() => void act(async () => {
                        await retryPendingTake(selectedBookshelf.id);
                        hapticSuccess();
                      })} />
                      <PlayerButton label="Discard" variant="destructive" disabled={busy || needsCheck} onPress={() => void act(async () => {
                        if (await confirmDiscard()) {
                          await discardPendingTake();
                          hapticLightImpact();
                        }
                      })} />
                    </>
                  )}
                </>
              )}
              {(readerPendingTake || pendingTakeWriteFailed) && !cameraBusy ? (
                <ThemedText>Your recording is waiting on the Bookshelf.</ThemedText>
              ) : draft?.media && !newTake && !cameraBusy ? (
                review
              ) : showStorySelection ? (
                <StorySelection
                  key={`${requestedId ?? ''}:${routeStoryType ?? 'choose-type'}:${editingSelection ? 'edit' : 'new'}`}
                  initialType={routeStoryType}
                  childName={requestedId || bookshelfOptions.length === 1 ? selectedBookshelf.childName : undefined}
                  onContinue={(selection) => {
                    const storySelection = toDraftStorySelection(selection);
                    setRecordingSelection(selection);
                    setEditingSelection(false);
                    setError(false);
                    const persist = draft && !hasTake
                      ? saveDraftStorySelection(draft.id, reader.id, storySelection)
                      : createDraft(reader.id, selectedBookshelf.id, {
                        selectedBookshelfIds: initialBookshelfIds,
                        storySelection,
                      });
                    void persist.catch((error) => {
                      reportClientFailure({ source: 'recording', phase: 'saveStorySelection', error });
                      if (mountedRef.current) setError(true);
                    });
                  }}
                />
              ) : Platform.OS === 'web' ? (
                <>
                  {activeSelection && (
                    <RecordingContext
                      selection={activeSelection}
                      onChange={!hasTake ? () => {
                        setRecordingSelection(undefined);
                        setEditingSelection(true);
                      } : undefined}
                    />
                  )}
                  <ThemedText>Recording works in the phone app.</ThemedText>
                  {sampleClipButton}
                </>
              ) : (
                <>
                  {newTake && (
                    <>
                      <ThemedText>Your last take is kept until you save a new one.</ThemedText>
                      <PlayerButton label="Keep last take" disabled={busy || cameraBusy} onPress={() => setReplacementId(undefined)} />
                    </>
                  )}
                  {activeSelection && (
                    <RecordingContext
                      selection={activeSelection}
                      onChange={!hasTake && !newTake && !cameraBusy ? () => {
                        setRecordingSelection(undefined);
                        setEditingSelection(true);
                      } : undefined}
                    />
                  )}
                  <CameraRecorder
                    ref={recorderRef}
                    readerId={reader.id}
                    bookshelfId={draft?.bookshelfId ?? selectedBookshelf.id}
                    replacementDraftId={replacementId}
                    listenerName={requestedId || bookshelfOptions.length === 1 ? selectedBookshelf.childName : undefined}
                    storyType={storyType}
                    reuseExistingDraft={newTake}
                    initialBookshelfIds={initialBookshelfIds}
                    onBusyChange={setCameraBusy}
                    onCaptureActive={(active) => {
                      setCaptureActive(active);
                      if (active) setAllowRemoval(false);
                    }}
                    onSaved={({ interrupted }) => {
                      setInterruptedReview(interrupted);
                      setReplacementId(undefined);
                      setEditingSelection(false);
                      setError(false);
                    }}
                  />
                  {sampleClipButton}
                </>
              )}
            </>
          )}
          {error && (
            <NoticeBanner tone="error">
              <ThemedText style={styles.errorText}>
                {tooLong
                  ? 'This Story is too long to add right now.'
                  : draft?.media
                    ? 'Your Story is still here. Please try again.'
                    : 'Something went wrong. Please try again.'}
              </ThemedText>
            </NoticeBanner>
          )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.parchment },
  scroll: { flex: 1 },
  content: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingTop: SpacingScale.md,
    paddingBottom: SpacingScale.xl,
  },
  inner: {
    width: '100%',
    maxWidth: BookshelfMaxWidth ?? 560,
    gap: SpacingScale.md,
  },
  submittingWrap: {
    gap: SpacingScale.sm,
  },
  submittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm + 2,
  },
  submittingText: {
    flex: 1,
    color: Palette.meadowInk,
  },
  submittingHint: {
    color: Palette.muted,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: Palette.hairline,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radii.pill,
    backgroundColor: Palette.moss,
  },
  errorText: {
    color: Palette.errorInk,
  },
  messageCard: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    ...Tactile?.bookplateCard,
  },
  recordingContext: {
    gap: SpacingScale.xs,
    padding: SpacingScale.md,
    ...Tactile?.bookplateCard,
  },
  talkingPoints: {
    gap: SpacingScale.xs,
    marginTop: SpacingScale.xs,
    paddingVertical: SpacingScale.sm,
    paddingHorizontal: SpacingScale.md,
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: Palette.chestnut,
    backgroundColor: Palette.vellum,
  },
  talkingPointText: {
    color: Palette.ink,
  },
});

function RecordingContext({
  selection,
  onChange,
}: {
  selection: RecordingSelection;
  onChange?: () => void;
}) {
  const label = selection.type === 'book-reading'
    ? 'Book choice'
    : selection.prompt ? 'Story prompt' : 'Your own story';
  const value = selection.type === 'book-reading'
    ? `${selection.book?.title ?? 'Book'}${selection.book?.author ? ` — ${selection.book.author}` : ''}`
    : selection.prompt ?? 'No prompt selected';
  const talkingPoints = selection.type === 'personal' && selection.talkingPoints?.length
    ? selection.talkingPoints
    : undefined;

  return (
    <View style={styles.recordingContext} testID="recording-selection-context">
      <ThemedText type="smallBold">{label}</ThemedText>
      <ThemedText>{value}</ThemedText>
      {talkingPoints && (
        <View style={styles.talkingPoints}>
          {talkingPoints.map((point) => (
            <ThemedText key={point} type="small" style={styles.talkingPointText}>
              {`• ${point}`}
            </ThemedText>
          ))}
        </View>
      )}
      {onChange && (
        <PlayerButton
          label="Change"
          testID="change-story-selection"
          variant="tertiary"
          onPress={onChange}
        />
      )}
    </View>
  );
}
