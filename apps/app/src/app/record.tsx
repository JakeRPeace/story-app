import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hapticLightImpact, hapticSuccess } from '@/lib/haptics';
import { confirmDiscard, confirmRecordAgain } from '@/components/confirm';
import { useAuth } from '@/auth/auth-provider';
import { PlayerButton } from '@/components/player/player-buttons';
import { CameraRecorder } from '@/components/record/camera-recorder';
import { ThemedText } from '@/components/themed-text';
import { Palette, SpacingScale } from '@/constants/theme';
import {
  createDraft,
  saveDraftClip,
  finishDraft,
  discardDraft,
  NeedsCheckError,
  PENDING_TAKE_UNSAVED_MESSAGE,
  PROTECTION_CHECK_MESSAGE,
  useLocalStories,
} from '@/data';

/** Record or finish the Reader's active draft under A-06's local persistence rules. */
export default function RecordScreen() {
  const { repository: storyRepository, getActiveDraft, pendingTake, pendingTakeWriteFailed, retryPendingTake, discardPendingTake, needsCheck } = useLocalStories();
  const { session } = useAuth();
  const reader = session?.identity.role === 'reader' ? session.identity : undefined;
  const readerPendingTake = reader && pendingTake?.readerId === reader.id ? pendingTake : null;
  const bookshelf = storyRepository.getDefaultBookshelf();
  const draft = reader && bookshelf ? getActiveDraft(reader.id, bookshelf.id) : undefined;
  const [busy, setBusy] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [error, setError] = useState(false);
  const [newTake, setNewTake] = useState(false);
  const [interruptedReview, setInterruptedReview] = useState(false);
  const pending = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function act(operation: () => Promise<void>) {
    if (pending.current || !mountedRef.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await operation();
    } catch (error) {
      if (mountedRef.current) setError(!(error instanceof NeedsCheckError));
    } finally {
      pending.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  const review = draft?.media ? (
    <>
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
        disabled={busy}
        onPress={() => void act(async () => {
          await finishDraft(draft.id);
          hapticSuccess();
          if (mountedRef.current) router.replace(`/story/${draft.id}`);
        })}
      />
      <PlayerButton
        label="Record Again"
        testID="record-again"
        disabled={busy || !bookshelf || needsCheck}
        onPress={() => void act(async () => {
          if (!bookshelf || needsCheck) return;
          if (await confirmRecordAgain() && mountedRef.current) {
            setInterruptedReview(false);
            setNewTake(true);
          }
        })}
      />
      <PlayerButton
        label="Discard"
        testID="discard-story"
        disabled={busy || needsCheck}
        onPress={() => void act(async () => {
          if (needsCheck || !await confirmDiscard() || !mountedRef.current) return;
          await discardDraft(draft.id);
          hapticLightImpact();
          if (mountedRef.current) router.replace('/');
        })}
      />
    </>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {!reader ? (
          <ThemedText>Sign in as a Reader to record a Story.</ThemedText>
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
                    <PlayerButton label="Try saving again" disabled={busy || needsCheck || !bookshelf} onPress={() => void act(async () => {
                      await retryPendingTake(bookshelf?.id);
                      hapticSuccess();
                    })} />
                    <PlayerButton label="Discard" disabled={busy || needsCheck} onPress={() => void act(async () => {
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
            ) : (
              <>
                {newTake && (
                  <>
                    <ThemedText>Your last take is kept until you save a new one.</ThemedText>
                    <PlayerButton label="Keep last take" disabled={busy || cameraBusy} onPress={() => setNewTake(false)} />
                  </>
                )}
                {Platform.OS === 'web' ? (
                  <ThemedText>Recording works in the phone app.</ThemedText>
                ) : bookshelf ? (
                  <CameraRecorder
                    readerId={reader.id}
                    bookshelfId={bookshelf.id}
                    reuseExistingDraft={newTake}
                    onBusyChange={setCameraBusy}
                    onSaved={({ interrupted }) => {
                      setInterruptedReview(interrupted);
                      setNewTake(false);
                      setError(false);
                    }}
                  />
                ) : (
                  <ThemedText>Your bookshelf is getting ready.</ThemedText>
                )}
                {__DEV__ && (
                  <PlayerButton
                    label="Use sample clip"
                    testID="use-sample-clip"
                    variant={Platform.OS === 'web' ? 'onMediaPrimary' : 'themed'}
                    disabled={busy || cameraBusy || !bookshelf || needsCheck}
                    onPress={() => void act(async () => {
                      if (!bookshelf || needsCheck) return;
                      const created = await createDraft(
                        reader.id,
                        bookshelf.id,
                        newTake ? { reuseExistingDraft: true } : undefined,
                      );
                      await saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 12000);
                      if (!mountedRef.current) return;
                      setInterruptedReview(false);
                      setNewTake(false);
                    })}
                  />
                )}
              </>
            )}
          </>
        )}
        {error && <ThemedText>{draft?.media ? 'Your Story is still here. Please try again.' : 'Something went wrong. Please try again.'}</ThemedText>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.paper,
  },
  content: {
    padding: SpacingScale.gutter,
    gap: SpacingScale.lg,
  },
});
