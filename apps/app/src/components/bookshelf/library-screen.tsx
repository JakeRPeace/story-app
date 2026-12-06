import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { StoryCard } from '@/components/bookshelf/story-card';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { storiesForChild, useAppStories } from '@/data';
import { PreviewAccountAccess } from '@/components/auth/preview-account-access';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ProfileSetupCard } from '@/components/parent-setup/profile-setup-card';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { addSafeAreaInset } from '@/lib/safe-area-content';
import type { DeletedStorySummary } from '@/data/story-repository';

// Keep the gate inline so Metro can strip the require from hosted production exports.
const DevLoginPanel =
  (__DEV__ || process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
    : null;

/** Your Library is the signed-in person's role-scoped Bookshelf collection. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { repository, loadError, retryLoad, hydrated } = useAppStories();
  const { session, provider, status, authLoadError, refresh } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const bookshelves = viewer ? repository.listBookshelves(viewer) : [];
  const needsProfile = provider === 'supabase' && !!session && session.identity.profileComplete === false;
  const [deletedStoriesState, setDeletedStoriesState] = useState<{ viewerId: string; rows: DeletedStorySummary[] }>({ viewerId: '', rows: [] });
  const [deletedErrorState, setDeletedErrorState] = useState<{ viewerId: string; message: string }>({ viewerId: '', message: '' });
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [deletedNow, setDeletedNow] = useState(() => Date.now());
  const deletedRequest = useRef(0);
  // Hosted SWR rebuilds `repository` after each remote snapshot; keep methods stable so
  // focus refresh does not re-fire and consume one-shot deleted-list failure mocks.
  const repositoryRef = useRef(repository);
  useEffect(() => { repositoryRef.current = repository; }, [repository]);
  const [restoringId, setRestoringId] = useState<string>();
  const deletedStories = deletedStoriesState.viewerId === viewer?.id ? deletedStoriesState.rows : [];
  const deletedError = deletedErrorState.viewerId === viewer?.id ? deletedErrorState.message : '';
  const deletedLoaded = !!viewer && (deletedStoriesState.viewerId === viewer.id || deletedErrorState.viewerId === viewer.id);
  const refreshDeletedStories = useCallback(async (preserveError = false) => {
    const request = ++deletedRequest.current;
    if (!viewer) return;
    setDeletedLoading(true);
    try {
      const rows = await repositoryRef.current.listDeletedStories(viewer);
      if (deletedRequest.current === request) {
        setDeletedStoriesState({ viewerId: viewer.id, rows });
        if (!preserveError) setDeletedErrorState({ viewerId: viewer.id, message: '' });
        setDeletedNow(Date.now());
      }
    } catch {
      if (deletedRequest.current === request) setDeletedErrorState({ viewerId: viewer.id, message: 'We couldn’t load Recently Deleted Stories.' });
    } finally {
      if (deletedRequest.current === request) setDeletedLoading(false);
    }
  }, [viewer]);

  useFocusEffect(useCallback(() => {
    if (!hydrated || !viewer) {
      deletedRequest.current += 1;
      return;
    }
    void refreshDeletedStories();
    return () => { deletedRequest.current += 1; };
  }, [hydrated, viewer, refreshDeletedStories]));

  const restoreDeletedStory = async (story: DeletedStorySummary) => {
    if (!viewer || restoringId) return;
    setRestoringId(story.id);
    setDeletedErrorState({ viewerId: viewer.id, message: '' });
    try {
      await repository.restoreDeletedStory(story.id, viewer);
      await refreshDeletedStories();
    } catch (error) {
      const unavailable = error instanceof Error && (
        error.message === 'Story unavailable' ||
        error.message === 'This Story was already restored, or is no longer available.'
      );
      setDeletedErrorState({ viewerId: viewer.id, message: unavailable
        ? 'This Story was already restored, or is no longer available.'
        : 'We couldn’t restore this Story. Try again.' });
      // 42501 means it may have been restored or claimed while this list was open.
      await refreshDeletedStories(true);
    } finally {
      setRestoringId(undefined);
    }
  };
  const rowTestIds = deletedStoryTestIds(deletedStories.map((story) => story.id));

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['left', 'right']}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: addSafeAreaInset(SpacingScale.xxl, insets.top),
              paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom),
            },
          ]}>
          <View style={styles.content}>
            {DevLoginPanel && provider === 'local' && <DevLoginPanel />}
            <View style={styles.heading}>
              <ThemedText type="title" accessibilityRole="header">Your Library</ThemedText>
              {(!viewer || viewer.role === 'parent') && (
                <ThemedText themeColor="textSecondary">Stories from loved ones</ThemedText>
              )}
            </View>
            <PreviewAccountAccess />
            {authLoadError ? (
              <View style={styles.emptyState}>
                <ThemedText>We couldn’t load your account.</ThemedText>
                <PlayerButton label="Try Again" testID="retry-account-access" onPress={() => { void refresh().catch(() => {}); }} />
              </View>
            ) : loadError ? (
              <View style={styles.list}>
                <ThemedText>We couldn’t open Your Library.</ThemedText>
                <PlayerButton label="Try Again" testID="retry-library" onPress={() => void retryLoad()} />
              </View>
            ) : needsProfile ? (
              <ProfileSetupCard userId={session.identity.id} />
            ) : !viewer ? (
              status === 'loading' ? (
                <ThemedText testID="library-auth-state">Checking your sign-in…</ThemedText>
              ) : provider === 'supabase' && status === 'signed-in' ? (
                <View style={styles.emptyState}>
                  <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                  <ThemedText type="subtitle" accessibilityRole="header">Your Library is ready for its first Bookshelf.</ThemedText>
                  <ThemedText>Create a Bookshelf for your child and start gathering Stories.</ThemedText>
                  <PlayerLinkButton href="/child/new" label="Add a Child" testID="library-add-first-child" variant="onMediaPrimary" />
                </View>
              ) : (
                <ThemedText testID="library-auth-state">Sign in to see Your Library.</ThemedText>
              )
            ) : !hydrated ? (
              <ThemedText>Opening Your Library…</ThemedText>
            ) : bookshelves.length === 0 ? (
              provider === 'supabase' ? (
                <View style={styles.emptyState}>
                  <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                  <ThemedText type="subtitle" accessibilityRole="header">Your Library is ready for its first Bookshelf.</ThemedText>
                  <ThemedText>Create a Bookshelf for your child and start gathering Stories.</ThemedText>
                  <PlayerLinkButton href="/child/new" label="Add a Child" testID="library-add-first-child" variant="onMediaPrimary" />
                </View>
              ) : (
                <View style={styles.emptyState}>
                  <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                  <ThemedText>Your Bookshelves will appear here.</ThemedText>
                </View>
              )
            ) : viewer.role === 'reader' ? (
              <View style={styles.list} testID="reader-library-by-child">
                {bookshelves.map((bookshelf) => {
                  const stories = repository.listStories(bookshelf.id, viewer);
                  return (
                    <View key={bookshelf.id} style={styles.childSection}>
                      <Link href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
                        <Pressable
                          accessibilityLabel={storiesForChild(bookshelf.childName)}
                          style={({ pressed }) => [styles.childHeadingTarget, pressed && styles.pressed]}>
                          <ThemedText type="subtitle" accessibilityRole="header" style={styles.childHeading}>
                            {storiesForChild(bookshelf.childName)}
                          </ThemedText>
                        </Pressable>
                      </Link>
                      {stories.length === 0 ? (
                        <ThemedText themeColor="textSecondary">No Stories yet for this child.</ThemedText>
                      ) : (
                        stories.map((story) => (
                          <StoryCard
                            key={`${bookshelf.id}:${story.id}`}
                            story={story}
                            bookshelfId={bookshelf.id}
                            showReaderAttribution={false}
                          />
                        ))
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              <View style={styles.list}>
                {bookshelves.map((bookshelf) => (
                  <Link key={bookshelf.id} href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`${bookshelf.name}, ${bookshelfCount(bookshelf.storyCount)}${(bookshelf.viewerRole ?? viewer.role) === 'parent' ? `, ${readerCount(bookshelf.readerCount)}` : ''}`}
                      style={({ pressed }) => [styles.cardTarget, pressed && styles.pressed]}>
                      <ThemedView type="backgroundElement" style={styles.card}>
                        <View style={styles.cardHeading}>
                          <FamilyAvatarMark avatarKey={bookshelf.childAvatarKey} fallbackLabel={bookshelf.childName ?? ''} />
                          <View style={styles.cardText}>
                            <ThemedText type="subtitle" style={styles.bookshelfName}>{bookshelf.name}</ThemedText>
                            <ThemedText themeColor="textSecondary">
                              {(bookshelf.viewerRole ?? viewer.role) === 'parent'
                                ? `${bookshelfCount(bookshelf.storyCount)} · ${readerCount(bookshelf.readerCount)}`
                                : bookshelfCount(bookshelf.storyCount)}
                            </ThemedText>
                          </View>
                        </View>
                      </ThemedView>
                    </Pressable>
                  </Link>
                ))}
              </View>
            )}
            {viewer && bookshelves.length > 0 && (
              <PlayerLinkButton
                href="/record"
                label="Record a Story"
                testID="library-record-story"
                variant="onMediaPrimary"
              />
            )}
            {viewer && (deletedLoading || !deletedLoaded || deletedStories.length > 0 || deletedError !== '') && (
              <View style={styles.list}>
                <ThemedText type="subtitle" accessibilityRole="header">Recently Deleted</ThemedText>
                {(deletedLoading || !deletedLoaded) && (
                  <ThemedText testID="library-recently-deleted-loading">Loading…</ThemedText>
                )}
                {deletedError ? (
                  <View style={styles.deletedError}>
                    <ThemedText>{deletedError}</ThemedText>
                    <PlayerButton
                      label="Try Again"
                      testID="library-recently-deleted-retry"
                      accessibilityLabel="Try Again"
                      disabled={deletedLoading}
                      onPress={() => void refreshDeletedStories()}
                    />
                  </View>
                ) : null}
                {deletedStories.map((story) => {
                  const days = Math.max(1, Math.ceil((Date.parse(story.restoreUntil) - deletedNow) / 86400000));
                  const daysLabel = `${days} ${days === 1 ? 'day' : 'days'} left`;
                  return (
                    <ThemedView key={story.id} type="backgroundElement" style={styles.deletedCard}>
                      <View style={styles.deletedCopy}>
                        <ThemedText type="subtitle">{story.title}</ThemedText>
                        <ThemedText themeColor="textSecondary">{daysLabel}</ThemedText>
                      </View>
                      <PlayerButton
                        label={restoringId === story.id ? 'Restoring…' : 'Restore'}
                        accessibilityLabel={`Restore ${story.title}, ${daysLabel}`}
                        testID={`library-recently-deleted-restore-${rowTestIds.get(story.id)}`}
                        disabled={!!restoringId || deletedLoading}
                        onPress={() => void restoreDeletedStory(story)}
                      />
                    </ThemedView>
                  );
                })}
              </View>
            )}
            {provider === 'supabase' && status === 'signed-in' && session?.identity.profileComplete && bookshelves.length > 0 && (
              <PlayerLinkButton
                href="/child/new"
                label="+ Add a Child"
                testID="library-add-child"
                variant="onMediaSecondary"
              />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function deletedStoryTestIds(ids: string[]): Map<string, string> {
  const sanitized = ids.map((id) => id.replace(/[^A-Za-z0-9_-]/g, '-'));
  const counts = new Map<string, number>();
  sanitized.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return new Map(ids.map((id, index) => {
    const base = sanitized[index];
    if (counts.get(base) === 1) return [id, base];
    let hash = 2166136261;
    for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    return [id, `${base}-${(hash >>> 0).toString(36)}`];
  }));
}

function bookshelfCount(value = 0): string {
  return `${value} ${value === 1 ? 'Story' : 'Stories'}`;
}

function readerCount(value = 0): string {
  return `${value} ${value === 1 ? 'Reader' : 'Readers'}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.page },
  scroll: { flex: 1 },
  scrollContent: { alignItems: 'center', paddingHorizontal: SpacingScale.gutter, paddingVertical: SpacingScale.xxl },
  content: { width: '100%', maxWidth: 620, gap: SpacingScale.xl },
  heading: { gap: SpacingScale.xs },
  emptyState: { gap: SpacingScale.md },
  emptyArtwork: { width: 164, height: 92, alignSelf: 'center' },
  list: { gap: SpacingScale.md },
  childSection: { gap: SpacingScale.md },
  childHeadingTarget: { minHeight: SpacingScale.touchTarget, justifyContent: 'center' },
  childHeading: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold, fontSize: 22, lineHeight: 28 },
  deletedCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SpacingScale.md, padding: SpacingScale.md, borderWidth: 1, borderColor: Palette.cardBorder, borderRadius: Radii.lg },
  deletedCopy: { flex: 1, gap: SpacingScale.xs },
  deletedError: { gap: SpacingScale.sm },
  cardTarget: { minHeight: SpacingScale.touchTarget },
  card: {
    gap: SpacingScale.xs,
    padding: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.xl,
    backgroundColor: Palette.card,
    ...Shadows.tab,
  },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.md },
  cardText: { flex: 1, gap: SpacingScale.xs },
  bookshelfName: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold, fontSize: 22, lineHeight: 28 },
  pressed: { opacity: 0.72 },
});
