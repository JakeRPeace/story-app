import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookshelfHeader } from '@/components/bookshelf/bookshelf-header';
import { EmptyBookshelf } from '@/components/bookshelf/empty-bookshelf';
import { StoryCard } from '@/components/bookshelf/story-card';
import { clearAutoplayRequest } from '@/components/player/autoplay-intent';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BookshelfMaxWidth, Palette, SpacingScale } from '@/constants/theme';
import { useAuth } from '@/auth/auth-provider';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import {
  finishDraft,
  discardDraft,
  useLocalStories,
} from '@/data/local-story-repository';

// TODO(A-03): delete when real auth lands
const DevLoginPanel = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
  : null;

/** Show Stories and the Reader's active draft (A-06); draft failures log ids only. */
export default function BookshelfScreen() {
  const { repository: storyRepository, getActiveDraft } = useLocalStories();
  const finishing = useRef(false);
  const [busy, setBusy] = useState(false);
  const { session } = useAuth();
  const bookshelf = storyRepository.getDefaultBookshelf();
  const stories = bookshelf ? storyRepository.listStories(bookshelf.id) : [];

  const reader = session?.identity.role === 'reader' ? session.identity : undefined;
  const draft = reader && bookshelf ? getActiveDraft(reader.id, bookshelf.id) : undefined;

  // Back on the Bookshelf, a pending "Play Next Story" request no longer applies.
  useFocusEffect(
    useCallback(() => {
      clearAutoplayRequest();
    }, []),
  );

  function handleFinishDraft() {
    if (!draft || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    void finishDraft(draft.id)
      .then(() => router.replace(`/story/${draft.id}`))
      .catch(() => console.info('[local-stories] finish failed', draft.id))
      .finally(() => {
        finishing.current = false;
        setBusy(false);
      });
  }

  function handleDiscardDraft() {
    if (!draft) return;
    void discardDraft(draft.id).catch(() =>
      console.info('[local-stories] discard failed', draft.id),
    );
  }

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.content}>
            {DevLoginPanel && <DevLoginPanel />}
            {bookshelf ? (
              <>
                <BookshelfHeader name={bookshelf.name} />
                {reader && (
                  <PlayerLinkButton
                    href="/record"
                    label="Record a Story"
                    testID="record-story"
                    variant="onMediaPrimary"
                  />
                )}
                {draft?.media && (
                  <View style={styles.list}>
                    <ThemedText>Your Story is still here.</ThemedText>
                    <PlayerButton
                      label="Finish"
                      testID="draft-finish"
                      variant="onMediaPrimary"
                      disabled={busy}
                      onPress={handleFinishDraft}
                    />
                    <PlayerButton
                      label="Discard"
                      testID="draft-discard"
                      disabled={busy}
                      onPress={handleDiscardDraft}
                    />
                  </View>
                )}
                {stories.length === 0 ? (
                  <EmptyBookshelf bookshelfName={bookshelf.name} childName={bookshelf.childName} />
                ) : (
                  <View style={styles.list}>
                    {stories.map((story) => (
                      <StoryCard key={story.id} story={story} />
                    ))}
                  </View>
                )}
              </>
            ) : (
              <ThemedText>We couldn&apos;t find this Bookshelf.</ThemedText>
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
    backgroundColor: Palette.paper,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingVertical: SpacingScale.xxl,
  },
  content: {
    width: '100%',
    maxWidth: BookshelfMaxWidth,
    gap: SpacingScale.xl,
  },
  list: {
    gap: SpacingScale.md,
  },
});
