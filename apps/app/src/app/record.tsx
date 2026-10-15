import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { confirmDiscard, confirmRecordAgain } from '@/components/confirm';
import { useAuth } from '@/auth/auth-provider';
import { BackToBookshelf, PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { Palette, SpacingScale } from '@/constants/theme';
import {
  createDraft,
  saveDraftClip,
  finishDraft,
  discardDraft,
  PROTECTION_CHECK_MESSAGE,
  useLocalStories,
} from '@/data';

/** Record or finish the Reader's active draft under A-06's local persistence rules. */
export default function RecordScreen() {
  const { repository: storyRepository, getActiveDraft, needsCheck } = useLocalStories();
  const { session } = useAuth();
  const reader = session?.identity.role === 'reader' ? session.identity : undefined;
  const bookshelf = storyRepository.getDefaultBookshelf();
  const draft = reader && bookshelf ? getActiveDraft(reader.id, bookshelf.id) : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [newTake, setNewTake] = useState(false);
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

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {!reader ? (
          <ThemedText>Sign in as a Reader to record a Story.</ThemedText>
        ) : (
          <>
            <ThemedText type="title">Record a Story</ThemedText>
            <ThemedText>Stories can be up to 30 minutes.</ThemedText>
            {needsCheck && <ThemedText>{PROTECTION_CHECK_MESSAGE}</ThemedText>}
            {draft?.media && !newTake ? (
              <>
                <ThemedText>{Platform.OS === 'web' ? 'Your sample Story is ready to finish.' : 'Your Story is safe on this phone.'}</ThemedText>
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
                  disabled={busy || !bookshelf || needsCheck}
                  onPress={() => void act(async () => {
                    if (!bookshelf) return;
                    if (await confirmRecordAgain()) setNewTake(true);
                  })}
                />
                {!__DEV__ && <ThemedText>Recording with the camera is coming soon.</ThemedText>}
                <PlayerButton
                  label="Discard"
                  testID="discard-story"
                  disabled={busy || needsCheck}
                  onPress={() => void act(async () => {
                    if (!await confirmDiscard()) return;
                    await discardDraft(draft.id);
                    router.replace('/');
                  })}
                />
              </>
            ) : __DEV__ ? (
              <>
                {newTake && (
                  <>
                    <ThemedText>Your last take is kept until you save a new one.</ThemedText>
                    <PlayerButton label="Keep last take" disabled={busy} onPress={() => setNewTake(false)} />
                  </>
                )}
                <PlayerButton
                  label="Use sample clip"
                  testID="use-sample-clip"
                  variant="onMediaPrimary"
                  disabled={busy || !bookshelf || needsCheck}
                  onPress={() => void act(async () => {
                    if (!bookshelf) return;
                    const created = await createDraft(reader.id, bookshelf.id, { reuseExistingDraft: newTake });
                    await saveDraftClip(created.id, { sampleKey: 'sample-recording' }, 12000);
                    setNewTake(false);
                  })}
                />
              </>
            ) : (
              <ThemedText>Recording with the camera is coming soon.</ThemedText>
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
