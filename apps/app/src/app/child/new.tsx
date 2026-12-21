import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { FamilyAvatarChoice } from '@/components/parent-setup/family-avatar-choice';
import { PlayerButton } from '@/components/player/player-buttons';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { StoryReveal } from '@/components/ui/motion';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, FontFamily, Palette, Radii, SpacingScale, Tactile } from '@/constants/theme';
import { familyRepository } from '@/data';
import type { BookshelfSummary, StorySummary } from '@/data/story-repository';
import { isValidFamilyName, normalizeFamilyName } from '@/domain/family-setup';
import type { FamilyAvatarKey } from '@/domain/family-setup';
import { addSafeAreaInset } from '@/lib/safe-area-content';

type SourceGroup = { bookshelf: BookshelfSummary; stories: StorySummary[] };

export default function NewChildScreen() {
  const insets = useSafeAreaInsets();
  const { provider, status, session, refresh } = useAuth();
  const [childName, setChildName] = useState('');
  const [avatarKey, setAvatarKey] = useState<FamilyAvatarKey>();
  const [createdBookshelf, setCreatedBookshelf] = useState<BookshelfSummary>();
  const [sources, setSources] = useState<SourceGroup[]>([]);
  const [selectedStoryIds, setSelectedStoryIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [loadingSources, setLoadingSources] = useState(false);
  const [error, setError] = useState<string>();
  const cleanName = normalizeFamilyName(childName);
  const userId = session?.identity.id;

  async function loadReuseOptions(target: BookshelfSummary) {
    if (!userId) return;
    setLoadingSources(true);
    setError(undefined);
    try {
      await refresh();
      const owned = await familyRepository.listOwnedBookshelves(userId);
      const previousShelves = owned.filter((shelf) => shelf.id !== target.id && (shelf.storyCount ?? 0) > 0);
      const allGroups = await Promise.all(previousShelves.map(async (bookshelf) => ({
        bookshelf,
        stories: await familyRepository.listReusableStories(userId, bookshelf.id),
      })));
      const seen = new Set<string>();
      setSources(allGroups.map((group) => ({
        ...group,
        stories: group.stories.filter((story) => {
          if (seen.has(story.id)) return false;
          seen.add(story.id);
          return true;
        }),
      })).filter((group) => group.stories.length > 0));
    } catch {
      setError('Your Bookshelf is ready, but we couldn’t load existing Stories. Try again or do this later.');
    } finally {
      setLoadingSources(false);
    }
  }

  async function createBookshelf() {
    if (!userId || !cleanName || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const created = await familyRepository.createChildBookshelf({
        childName: cleanName,
        ...(avatarKey ? { avatarKey } : {}),
      });
      setCreatedBookshelf(created);
      void loadReuseOptions(created);
    } catch {
      setError('We couldn’t create this Bookshelf. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function toggleStory(storyId: string) {
    setSelectedStoryIds((current) => {
      const next = new Set(current);
      if (next.has(storyId)) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
  }

  async function addSelectedStories() {
    if (!createdBookshelf || !selectedStoryIds.size || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      for (const group of sources) {
        const storyIds = group.stories.filter((story) => selectedStoryIds.has(story.id)).map((story) => story.id);
        if (storyIds.length) {
          await familyRepository.shareStories(group.bookshelf.id, createdBookshelf.id, storyIds);
        }
      }
      router.replace('/');
    } catch {
      setError('We couldn’t add those Stories. They’re still safe on their original Bookshelves. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (status === 'loading') {
    return <CenteredMessage title="Opening Parent setup…" />;
  }
  if (provider !== 'supabase' || !session) {
    return <CenteredMessage title="Sign in to create a Bookshelf." onBack={() => router.replace('/')} />;
  }
  if (!session.identity.profileComplete) {
    return <CenteredMessage title="Complete your profile first." onBack={() => router.replace('/')} />;
  }

  return (
    <ThemedView style={styles.screen}>
      <PaperWash />
      <SafeAreaView style={styles.screen} edges={['left', 'right']}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: SpacingScale.lg,
              paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom),
            },
          ]}>
          {!createdBookshelf ? (
            <View style={styles.card}>
              <ThemedText type="title" accessibilityRole="header" style={styles.title}>Who is this Bookshelf for?</ThemedText>
              <ThemedText>Give your child a place for Stories from the people who love them.</ThemedText>
              <View style={styles.field}>
                <ThemedText style={styles.fieldLabel}>Child’s name</ThemedText>
                <TextInput
                  accessibilityLabel="Child’s name"
                  testID="new-child-name"
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!busy}
                  maxLength={60}
                  onChangeText={setChildName}
                  onSubmitEditing={() => void createBookshelf()}
                  placeholder="Child’s name"
                  placeholderTextColor={Palette.muted}
                  selectionColor={Palette.moss}
                  returnKeyType="done"
                  enterKeyHint="done"
                  value={childName}
                  style={styles.input}
                />
              </View>
              <FamilyAvatarChoice value={avatarKey} onChange={setAvatarKey} label="Optional avatar" />
              <ThemedText style={styles.helper}>You can skip this and use initials.</ThemedText>
              {error && <ThemedText accessibilityLiveRegion="polite" style={styles.error}>{error}</ThemedText>}
              <PlayerButton
                label={busy ? 'Creating…' : 'Create Bookshelf'}
                testID="create-child-bookshelf"
                variant="onMediaPrimary"
                fullWidth
                disabled={busy || !isValidFamilyName(cleanName, 60)}
                onPress={() => void createBookshelf()}
              />
            </View>
          ) : (
            <StoryReveal key="created" distance={10} scaleFrom={0.98} duration={320} style={styles.card}>
              <ThemedText type="title" accessibilityRole="header" style={styles.title}>
                {createdBookshelf.name} is ready. ❤️
              </ThemedText>
              {loadingSources ? (
                <ThemedText accessibilityLiveRegion="polite" themeColor="textSecondary">
                  Looking for Stories you can reuse…
                </ThemedText>
              ) : sources.length > 0 ? (
                <View style={styles.sources}>
                  <ThemedText>Would you like to add Stories from another Bookshelf?</ThemedText>
                  {sources.map((group) => (
                    <View key={group.bookshelf.id} style={styles.sourceGroup}>
                      <ThemedText type="subtitle" style={styles.sourceTitle}>{group.bookshelf.name}</ThemedText>
                      {group.stories.map((story) => {
                        const checked = selectedStoryIds.has(story.id);
                        return (
                          <Pressable
                            key={story.id}
                            accessibilityRole="checkbox"
                            accessibilityLabel={`${story.title}, ${checked ? 'selected' : 'not selected'}`}
                            accessibilityState={{ checked }}
                            onPress={() => toggleStory(story.id)}
                            style={[styles.storyChoice, checked && styles.storyChoiceSelected]}>
                            <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                              {checked && <ThemedText style={styles.checkmark}>✓</ThemedText>}
                            </View>
                            <View style={styles.storyText}>
                              <ThemedText style={styles.storyTitle}>{story.title}</ThemedText>
                              <ThemedText themeColor="textSecondary">Read by {story.readerName}</ThemedText>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                  <PlayerButton
                    label={busy
                      ? 'Adding…'
                      : selectedStoryIds.size === 1
                        ? 'Add 1 Story'
                        : `Add ${selectedStoryIds.size || 'selected'} Stories`}
                    testID="reuse-selected-stories"
                    variant="onMediaPrimary"
                    fullWidth
                    disabled={busy || loadingSources || selectedStoryIds.size === 0}
                    onPress={() => void addSelectedStories()}
                  />
                </View>
              ) : (
                <>
                  <ThemedText themeColor="textSecondary">
                    {createdBookshelf.childName
                      ? `Start with a Story of your own, or invite someone special to read to ${createdBookshelf.childName}.`
                      : 'Start with a Story of your own, or invite someone special to read.'}
                  </ThemedText>
                  <PlayerButton
                    label={`Open ${createdBookshelf.name}`}
                    testID="open-new-bookshelf"
                    variant="onMediaPrimary"
                    fullWidth
                    disabled={busy}
                    onPress={() => router.replace({ pathname: '/bookshelf/[id]', params: { id: createdBookshelf.id } })}
                  />
                </>
              )}
              {error && <ThemedText accessibilityLiveRegion="polite" style={styles.error}>{error}</ThemedText>}
              {isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS) ? (
                <PlayerButton
                  label={createdBookshelf.childName ? `Invite Someone to Read to ${createdBookshelf.childName}` : 'Invite a Reader'}
                  testID="invite-readers-for-child"
                  fullWidth
                  disabled={busy || loadingSources}
                  onPress={() => router.replace({ pathname: '/bookshelf/[id]/readers/invite', params: { id: createdBookshelf.id } })}
                />
              ) : null}
              <PlayerButton
                label="Do this later"
                variant="tertiary"
                testID="defer-child-setup"
                disabled={busy || loadingSources}
                onPress={() => router.replace('/')}
              />
              {error && !sources.length && !loadingSources && (
                <PlayerButton label="Try Again" testID="retry-reuse-options" disabled={busy} onPress={() => void loadReuseOptions(createdBookshelf)} />
              )}
            </StoryReveal>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function CenteredMessage({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.card}>
        <ThemedText type="subtitle" accessibilityRole="header">{title}</ThemedText>
        {onBack && <PlayerButton label="Your Library" onPress={onBack} />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.parchment },
  safeArea: { flex: 1, justifyContent: 'center', backgroundColor: Palette.parchment, padding: SpacingScale.gutter },
  content: { flexGrow: 1, alignItems: 'center', gap: SpacingScale.lg, paddingHorizontal: SpacingScale.gutter },
  card: {
    ...Tactile?.bookplateCard,
    width: '100%',
    maxWidth: BookshelfMaxWidth,
    alignSelf: 'center',
    gap: SpacingScale.lg,
    padding: SpacingScale.xl,
  },
  title: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  field: { gap: SpacingScale.xs },
  fieldLabel: { fontFamily: FontFamily.bodySemiBold, color: Palette.inkStrong },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
  },
  helper: { color: Palette.muted },
  error: { color: Palette.errorInk },
  sources: { gap: SpacingScale.lg },
  sourceGroup: { gap: SpacingScale.xs },
  sourceTitle: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  storyChoice: {
    minHeight: SpacingScale.touchTarget + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderRadius: Radii.lg,
    backgroundColor: Palette.linenInset,
  },
  storyChoiceSelected: { borderColor: Palette.mossBorder, backgroundColor: Palette.meadowTint },
  checkbox: { width: 24, height: 24, borderRadius: Radii.pill, borderWidth: 1.5, borderColor: Palette.bevelStrong, backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { borderColor: Palette.moss, backgroundColor: Palette.moss },
  checkmark: { color: Palette.card, fontFamily: FontFamily.bodyBold, fontSize: 14, lineHeight: 18 },
  storyText: { flex: 1, gap: 2 },
  storyTitle: { fontFamily: FontFamily.bodySemiBold, color: Palette.inkStrong },
});
