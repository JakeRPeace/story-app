import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { confirmDiscard, confirmLeaveRecording, confirmRecordAgain } from '@/components/confirm';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { CameraRecorder, type CameraRecorderHandle } from '@/components/record/camera-recorder';
import { DraftReview } from '@/components/record/draft-review';
import { BookshelfPicker } from '@/components/record/bookshelf-picker';
import {
  canPublishToBookshelves,
  filterActiveReaderBookshelves,
  primaryBookshelfId,
  restoreBookshelfSelection,
  shouldShowBookshelfPicker,
  toggleBookshelfSelection,
} from '@/components/record/bookshelf-picker-state';
import { ThemedText } from '@/components/themed-text';
import { Palette, SpacingScale } from '@/constants/theme';
import { addSafeAreaInset } from '@/lib/safe-area-content';
import {
  createDraft,
  saveDraftClip,
  saveDraftTitle,
  saveDraftBookshelfSelection,
  submitDraft,
  discardDraft,
  getDraftPlaybackSource,
  NeedsCheckError,
  PENDING_TAKE_UNSAVED_MESSAGE,
  PROTECTION_CHECK_MESSAGE,
  useAppStories,
} from '@/data';
import { resolveRecordingBookshelf } from '@/data/story-repository';
import type { StoryType } from '@/domain/types';

/** Record or finish the Reader's active draft under A-06's local persistence rules. */
export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const { repository, hydrated, getActiveDraft, pendingTake, pendingTakeWriteFailed, retryPendingTake, discardPendingTake, needsCheck } = useAppStories();
  const { session } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const reader = viewer?.role === 'reader' ? session?.identity : undefined;
  const { bookshelfId: requestedBookshelfId, type: storyTypeParam } = useLocalSearchParams<{ bookshelfId?: string | string[]; type?: StoryType }>();
  const requestedParam = Array.isArray(requestedBookshelfId) ? requestedBookshelfId[0] : requestedBookshelfId;
  const requestedId = typeof requestedParam === 'string' ? requestedParam.trim() || undefined : undefined;
  const bookshelfOptions = useMemo(() => viewer?.role === 'reader'
    ? filterActiveReaderBookshelves(repository.listBookshelves(viewer))
    : [], [repository, viewer]);
  const initialChoice = resolveRecordingBookshelf(bookshelfOptions, requestedId);
  const [pickedBookshelfId, setPickedBookshelfId] = useState<string>();
  const [bookshelfSelection, setBookshelfSelection] = useState<{ draftId: string; bookshelfIds: string[] }>();
  const selectedBookshelf = requestedId
    ? initialChoice.kind === 'selected' ? initialChoice.bookshelf : undefined
    : pickedBookshelfId
      ? bookshelfOptions.find((item) => item.id === pickedBookshelfId)
      : initialChoice.kind === 'selected' ? initialChoice.bookshelf : undefined;
  const shouldPickBookshelf = !requestedId && !selectedBookshelf && initialChoice.kind === 'pick';
  const unavailableBookshelf = !!requestedId && initialChoice.kind === 'unavailable';
  const draft = reader && selectedBookshelf ? getActiveDraft(reader.id, selectedBookshelf.id) : undefined;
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
  const navigation = useNavigation();
  const [draftNote, setDraftNote] = useState<{ draftId: string; value: string }>();
  const [draftTitle, setDraftTitle] = useState<{ draftId: string; value: string }>();
  const note = draftNote && draftNote.draftId === draft?.id ? draftNote.value : draft?.note ?? '';
  const title = draftTitle && draftTitle.draftId === draft?.id ? draftTitle.value : draft?.title ?? '';
  const [busy, setBusy] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [error, setError] = useState(false);
  const [newTake, setNewTake] = useState(false);
  const [interruptedReview, setInterruptedReview] = useState(false);
  const pending = useRef(false);
  const mountedRef = useRef(true);
  const recorderRef = useRef<CameraRecorderHandle>(null);
  const captureActiveRef = useRef(false);
  const allowRemovalRef = useRef(false);
  const promptOpenRef = useRef(false);
  const storyType = storyTypeParam === 'book-reading' || storyTypeParam === 'personal' ? storyTypeParam : undefined;

  useEffect(() => {
    if (!reader || !draft || persistedBookshelfIds === undefined) return;
    if (JSON.stringify(persistedBookshelfIds) === JSON.stringify(selectedBookshelfIds)) return;
    void saveDraftBookshelfSelection(draft.id, reader.id, selectedBookshelfIds).then(() => {
      if (!mountedRef.current) return;
      setBookshelfSelection((current) => current?.draftId === draft.id
        && JSON.stringify(current.bookshelfIds) === JSON.stringify(persistedBookshelfIds)
        ? undefined
        : current);
    }).catch(() => {
      if (mountedRef.current) setError(true);
    });
  }, [draft, reader, persistedBookshelfIds, selectedBookshelfIds, bookshelfSelection]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (!captureActiveRef.current || allowRemovalRef.current) return;
    event.preventDefault();
    if (promptOpenRef.current) return;
    promptOpenRef.current = true;
    void (async () => {
      try {
        if (!await confirmLeaveRecording()) return;
        if (!await confirmDiscard()) return;
        await recorderRef.current?.discardAndWait();
        allowRemovalRef.current = true;
        navigation.dispatch(event.data.action);
      } catch {
        if (mountedRef.current) setError(true);
      } finally {
        promptOpenRef.current = false;
      }
    })();
  }), [navigation]);

  async function act(operation: () => Promise<void>) {
    if (pending.current || !mountedRef.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await operation();
    } catch (caught) {
      if (mountedRef.current) setError(!(caught instanceof NeedsCheckError));
    } finally {
      pending.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  const review = draft?.media ? (
    <>
      <DraftReview
        source={getDraftPlaybackSource(draft.id)}
        listenerName={selectedBookshelf?.childName}
        title={title}
        onChangeTitle={(value) => {
          setDraftTitle({ draftId: draft.id, value });
          setError(false);
          if (reader) {
            void saveDraftTitle(draft.id, reader.id, value).catch(() => {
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
            void saveDraftBookshelfSelection(draft.id, draft.readerId, next).then(() => {
              if (!mountedRef.current) return;
              setBookshelfSelection((current) => current === optimistic ? undefined : current);
            }).catch(() => {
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
      <PlayerButton
        label="Finish"
        testID="finish-story"
        variant="onMediaPrimary"
        disabled={busy || !canPublishSelectedBookshelves || !primarySelectedBookshelfId}
        onPress={() => void act(async () => {
          Keyboard.dismiss();
          const published = await submitDraft(draft.id, reader?.id, {
            note: note.trim() || undefined,
            title: title.trim() || undefined,
            bookshelfIds: selectedBookshelfIds,
            primaryBookshelfId: primarySelectedBookshelfId,
          });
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
        })}
      />
      <PlayerButton
        label="Record Again"
        testID="record-again"
        disabled={busy || !selectedBookshelf || needsCheck}
        onPress={() => void act(async () => {
          if (!selectedBookshelf || needsCheck) return;
          if (await confirmRecordAgain() && mountedRef.current) {
            Keyboard.dismiss();
            setInterruptedReview(false);
            setNewTake(true);
          }
        })}
      />
      <PlayerButton
        label="Discard"
        testID="discard-story"
        variant="destructive"
        disabled={busy || needsCheck}
        onPress={() => void act(async () => {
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
  const sampleClipButton = __DEV__ ? (
    <PlayerButton
      label="Use sample clip"
      testID="use-sample-clip"
      variant="onMediaSecondary"
      disabled={busy || cameraBusy || needsCheck}
      onPress={() => void act(async () => {
        if (needsCheck || !reader || !selectedBookshelf) return;
        const created = await createDraft(
          reader.id,
          selectedBookshelf.id,
          newTake ? { reuseExistingDraft: true } : undefined,
        );
        await saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 12000);
        setInterruptedReview(false);
        setNewTake(false);
      })}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={headerHeight}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: addSafeAreaInset(SpacingScale.gutter, insets.bottom) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
          {!hydrated ? (
            <ThemedText>Opening your Bookshelves…</ThemedText>
          ) : !reader ? (
            <ThemedText>Sign in as a Reader to record a Story.</ThemedText>
          ) : unavailableBookshelf ? (
            <View style={styles.messageCard}>
              <ThemedText type="subtitle" accessibilityRole="header">We couldn&apos;t find this Bookshelf.</ThemedText>
              <PlayerLinkButton href="/" label="Back to Your Library" />
            </View>
          ) : shouldPickBookshelf ? (
            <View style={styles.messageCard} testID="bookshelf-picker">
              <ThemedText type="subtitle" accessibilityRole="header">Who is this Story for?</ThemedText>
              {bookshelfOptions.map((bookshelf) => (
                <PlayerButton
                  key={bookshelf.id}
                  label={bookshelf.name}
                  testID={`choose-bookshelf-${bookshelf.id}`}
                  onPress={() => setPickedBookshelfId(bookshelf.id)}
                />
              ))}
            </View>
          ) : !selectedBookshelf ? (
            <ThemedText>Your Bookshelves are getting ready.</ThemedText>
          ) : (
            <>
              <ThemedText type="title">Record a Story</ThemedText>
              <ThemedText>Stories can be up to 30 minutes.</ThemedText>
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
              ) : Platform.OS === 'web' ? (
                <>
                  <ThemedText>Recording works in the phone app.</ThemedText>
                  {sampleClipButton}
                </>
              ) : (
                <>
                  {newTake && (
                    <>
                      <ThemedText>Your last take is kept until you save a new one.</ThemedText>
                      <PlayerButton label="Keep last take" disabled={busy || cameraBusy} onPress={() => setNewTake(false)} />
                    </>
                  )}
                  <CameraRecorder
                    ref={recorderRef}
                    readerId={reader.id}
                    bookshelfId={selectedBookshelf.id}
                    listenerName={selectedBookshelf.childName}
                    storyType={storyType}
                    reuseExistingDraft={newTake}
                    onBusyChange={setCameraBusy}
                    onCaptureActive={(active) => {
                      captureActiveRef.current = active;
                    }}
                    onSaved={({ interrupted }) => {
                      setInterruptedReview(interrupted);
                      setNewTake(false);
                      setError(false);
                    }}
                  />
                  {sampleClipButton}
                </>
              )}
            </>
          )}
          {error && <ThemedText>{draft?.media ? 'Your Story is still here. Please try again.' : 'Something went wrong. Please try again.'}</ThemedText>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.page },
  scroll: { flex: 1 },
  content: { padding: SpacingScale.gutter, gap: SpacingScale.lg },
  messageCard: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: SpacingScale.md,
    backgroundColor: Palette.card,
  },
});
