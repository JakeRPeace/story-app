import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { confirmDiscard, confirmRecordAgain } from '@/components/confirm';
import { useAuth } from '@/auth/auth-provider';
import { BackToBookshelf, PlayerButton } from '@/components/player/player-buttons';
import { CameraRecorder } from '@/components/record/camera-recorder';
import { PermissionGate } from '@/components/record/permission-gate';
import { ThemedText } from '@/components/themed-text';
import { Palette, SpacingScale } from '@/constants/theme';
import {
  createDraft,
  saveDraftClip,
  finishDraft,
  discardDraft,
  useLocalStories,
} from '@/data';

/** Record or finish the Reader's active draft under A-06's local persistence rules. */
export default function RecordScreen() {
  const { repository: storyRepository, getActiveDraft } = useLocalStories();
  const { session } = useAuth();
  const reader = session?.identity.role === 'reader' ? session.identity : undefined;
  const bookshelf = storyRepository.getDefaultBookshelf();
  const draft = reader && bookshelf ? getActiveDraft(reader.id, bookshelf.id) : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [newTake, setNewTake] = useState(false);
  const [interruptedReview, setInterruptedReview] = useState(false);
  const pending = useRef(false);

  async function act(operation: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await operation();
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const review = draft?.media ? (
    <>
      <ThemedText type={interruptedReview ? 'subtitle' : 'default'}>
        {interruptedReview
          ? 'Your Story is still here.'
          : Platform.OS === 'web'
            ? 'Your sample Story is ready to finish.'
            : 'Your Story is safe on this phone.'}
      </ThemedText>
      <PlayerButton
        label="Finish"
        testID="finish-story"
        variant="onMediaPrimary"
        disabled={busy}
        onPress={() => void act(async () => {
          await finishDraft(draft.id);
          router.replace(`/story/${draft.id}`);
        })}
      />
      <PlayerButton
        label="Record Again"
        testID="record-again"
        disabled={busy || !bookshelf}
        onPress={() => void act(async () => {
          if (!bookshelf) return;
          if (await confirmRecordAgain()) {
            setInterruptedReview(false);
            setNewTake(true);
          }
        })}
      />
      <PlayerButton
        label="Discard"
        testID="discard-story"
        disabled={busy}
        onPress={() => void act(async () => {
          if (!await confirmDiscard()) return;
          await discardDraft(draft.id);
          router.replace('/');
        })}
      />
    </>
  ) : null;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {!reader ? (
          <ThemedText>Sign in as a Reader to record a Story.</ThemedText>
        ) : (
          <>
            <ThemedText type="title">Record a Story</ThemedText>
            <ThemedText>Stories can be up to 30 minutes.</ThemedText>
            {draft?.media && !newTake ? (
              interruptedReview && Platform.OS !== 'web'
                ? <PermissionGate>{review}</PermissionGate>
                : review
            ) : (
              <>
                {newTake && (
                  <>
                    <ThemedText>Your last take is kept until you save a new one.</ThemedText>
                    <PlayerButton label="Keep last take" disabled={busy} onPress={() => setNewTake(false)} />
                  </>
                )}
                {Platform.OS === 'web' ? (
                  <ThemedText>Recording works in the phone app.</ThemedText>
                ) : bookshelf ? (
                  <CameraRecorder
                    readerId={reader.id}
                    bookshelfId={bookshelf.id}
                    reuseExistingDraft={newTake}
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
                    disabled={busy || !bookshelf}
                    onPress={() => void act(async () => {
                      if (!bookshelf) return;
                      const created = await createDraft(
                        reader.id,
                        bookshelf.id,
                        newTake ? { reuseExistingDraft: true } : undefined,
                      );
                      await saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 12000);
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
        <BackToBookshelf />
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
