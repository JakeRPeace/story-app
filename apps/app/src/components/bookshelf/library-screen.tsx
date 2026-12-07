import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PreviewAccountAccess } from '@/components/auth/preview-account-access';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { StoryCard } from '@/components/bookshelf/story-card';
import { DevLoginPanel } from '@/components/dev/optional-dev-login';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ProfileSetupCard } from '@/components/parent-setup/profile-setup-card';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BookplateCard, ShelfLedge } from '@/components/ui/bookplate-card';
import { GentleFloat, MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, Palette, SpacingScale } from '@/constants/theme';
import { storiesForChild, useAppStories } from '@/data';
import type { BookshelfSummary, DeletedStorySummary } from '@/data/story-repository';
import { addSafeAreaInset } from '@/lib/safe-area-content';

/** Your Library is the signed-in person's role-scoped Bookshelf collection. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { repository, loadError, retryLoad, hydrated } = useAppStories();
  const { session, provider, status, authLoadError, refresh } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const bookshelves = viewer ? repository.listBookshelves(viewer) : [];
  const needsProfile = provider === 'supabase' && !!session && session.identity.profileComplete === false;
  const showWelcomeCover = provider === 'supabase' && !viewer && status !== 'loading' && status !== 'signed-in' && !authLoadError && !loadError;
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
      <PaperWash />
      <SafeAreaView style={styles.screenTransparent} edges={['left', 'right']}>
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
            {!showWelcomeCover ? (
              <View style={styles.headerRow}>
                <View style={styles.heading}>
                  <ThemedText type="title" accessibilityRole="header">Your Library</ThemedText>
                  {(!viewer || viewer.role === 'parent') && (
                    <ThemedText type="tagline">Stories from loved ones</ThemedText>
                  )}
                </View>
                <GardenArtwork variant="sprig" style={styles.headerSprig} />
              </View>
            ) : null}
            <PreviewAccountAccess />
            {authLoadError ? (
              <NoticeBanner tone="error">
                <ThemedText style={styles.errorText}>We couldn’t load your account.</ThemedText>
                <PlayerButton label="Try Again" testID="retry-account-access" onPress={() => { void refresh().catch(() => {}); }} />
              </NoticeBanner>
            ) : loadError ? (
              <NoticeBanner tone="error">
                <ThemedText style={styles.errorText}>We couldn’t open Your Library.</ThemedText>
                <PlayerButton label="Try Again" testID="retry-library" onPress={() => void retryLoad()} />
              </NoticeBanner>
            ) : needsProfile ? (
              <ProfileSetupCard userId={session.identity.id} />
            ) : !viewer ? (
              status === 'loading' ? (
                <ThemedText testID="library-auth-state" themeColor="textSecondary">Checking your sign-in…</ThemedText>
              ) : provider === 'supabase' && status === 'signed-in' ? (
                <StoryReveal distance={10} duration={340}>
                  <BookplateCard framed style={styles.emptyState}>
                    <GentleFloat amplitude={3}>
                      <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                    </GentleFloat>
                    <ThemedText type="subtitle" accessibilityRole="header" style={styles.centered}>
                      Your Library is ready for its first Bookshelf.
                    </ThemedText>
                    <ThemedText themeColor="textSecondary" style={styles.centered}>
                      Create a Bookshelf for your child and start gathering Stories.
                    </ThemedText>
                    <PlayerLinkButton href="/child/new" label="Add a Child" testID="library-add-first-child" variant="onMediaPrimary" fullWidth />
                  </BookplateCard>
                </StoryReveal>
              ) : showWelcomeCover ? null : (
                <ThemedText testID="library-auth-state" themeColor="textSecondary">Sign in to see Your Library.</ThemedText>
              )
            ) : !hydrated ? (
              <ThemedText themeColor="textSecondary">Opening Your Library…</ThemedText>
            ) : bookshelves.length === 0 ? (
              provider === 'supabase' ? (
                <StoryReveal distance={10} duration={340}>
                  <BookplateCard framed style={styles.emptyState}>
                    <GentleFloat amplitude={3}>
                      <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                    </GentleFloat>
                    <ThemedText type="subtitle" accessibilityRole="header" style={styles.centered}>
                      Your Library is ready for its first Bookshelf.
                    </ThemedText>
                    <ThemedText themeColor="textSecondary" style={styles.centered}>
                      Create a Bookshelf for your child and start gathering Stories.
                    </ThemedText>
                    <PlayerLinkButton href="/child/new" label="Add a Child" testID="library-add-first-child" variant="onMediaPrimary" fullWidth />
                  </BookplateCard>
                </StoryReveal>
              ) : (
                <StoryReveal distance={10} duration={340}>
                  <BookplateCard framed style={styles.emptyState}>
                    <GentleFloat amplitude={3}>
                      <GardenArtwork variant="storybook" style={styles.emptyArtwork} />
                    </GentleFloat>
                    <ThemedText themeColor="textSecondary" style={styles.centered}>
                      Your Bookshelves will appear here.
                    </ThemedText>
                  </BookplateCard>
                </StoryReveal>
              )
            ) : viewer.role === 'reader' ? (
              <View style={styles.list} testID="reader-library-by-child">
                {bookshelves.map((bookshelf, sectionIndex) => {
                  const stories = repository.listStories(bookshelf.id, viewer);
                  return (
                    <StoryReveal
                      key={bookshelf.id}
                      delay={Math.min(sectionIndex * 60, 240)}
                      distance={8}
                      duration={300}
                      style={styles.childSection}>
                      <Link href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
                        <Pressable
                          accessibilityLabel={storiesForChild(bookshelf.childName)}
                          style={({ pressed }) => [styles.childHeadingTarget, pressed && styles.pressed]}>
                          <ThemedText type="subtitle" accessibilityRole="header" style={styles.childHeading}>
                            {storiesForChild(bookshelf.childName)}
                          </ThemedText>
                          <View style={styles.chevronBox}>
                            <GardenArtwork variant="icon-chevron" color={Palette.muted} />
                          </View>
                        </Pressable>
                      </Link>
                      {stories.length === 0 ? (
                        <BookplateCard tone="vellum" style={styles.emptySectionCard}>
                          <ThemedText themeColor="textSecondary">No Stories yet for this child.</ThemedText>
                        </BookplateCard>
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
                    </StoryReveal>
                  );
                })}
              </View>
            ) : (
              <View style={styles.shelfList}>
                {bookshelves.map((bookshelf, index) => (
                  <StoryReveal key={bookshelf.id} delay={Math.min(index * 55, 275)} distance={10} duration={320}>
                    <LibraryBookshelfUnit bookshelf={bookshelf} fallbackRole={viewer.role} />
                  </StoryReveal>
                ))}
              </View>
            )}
            {viewer && bookshelves.length > 0 && (
              <View style={styles.primaryCtaWrap}>
                <PlayerLinkButton
                  href="/record"
                  label="Record a Story"
                  testID="library-record-story"
                  variant="onMediaPrimary"
                  pill
                  fullWidth
                />
              </View>
            )}
            {viewer && (deletedLoading || !deletedLoaded || deletedStories.length > 0 || deletedError !== '') && (
              <View style={styles.deletedSection}>
                <ThemedText type="subtitle" accessibilityRole="header">Recently Deleted</ThemedText>
                {(deletedLoading || !deletedLoaded) && (
                  <ThemedText testID="library-recently-deleted-loading" themeColor="textSecondary">Loading…</ThemedText>
                )}
                {deletedError ? (
                  <NoticeBanner tone="error">
                    <ThemedText style={styles.errorText}>{deletedError}</ThemedText>
                    <PlayerButton
                      label="Try Again"
                      testID="library-recently-deleted-retry"
                      accessibilityLabel="Try Again"
                      disabled={deletedLoading}
                      onPress={() => void refreshDeletedStories()}
                    />
                  </NoticeBanner>
                ) : null}
                {deletedStories.map((story) => {
                  const days = Math.max(1, Math.ceil((Date.parse(story.restoreUntil) - deletedNow) / 86400000));
                  const daysLabel = `${days} ${days === 1 ? 'day' : 'days'} left`;
                  return (
                    <BookplateCard key={story.id} tone="vellum" style={styles.deletedCard}>
                      <View style={styles.deletedCopy}>
                        <ThemedText type="cardTitle">{story.title}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">{daysLabel}</ThemedText>
                      </View>
                      <PlayerButton
                        label={restoringId === story.id ? 'Restoring…' : 'Restore'}
                        accessibilityLabel={`Restore ${story.title}, ${daysLabel}`}
                        testID={`library-recently-deleted-restore-${rowTestIds.get(story.id)}`}
                        disabled={!!restoringId || deletedLoading}
                        onPress={() => void restoreDeletedStory(story)}
                      />
                    </BookplateCard>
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
                fullWidth
              />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function LibraryBookshelfUnit({
  bookshelf,
  fallbackRole,
}: {
  bookshelf: BookshelfSummary;
  fallbackRole: 'parent' | 'reader';
}) {
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.5 });
  const effectiveRole = bookshelf.viewerRole ?? fallbackRole;

  return (
    <View style={styles.shelfUnit}>
      <Link href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${bookshelf.name}, ${bookshelfCount(bookshelf.storyCount)}${effectiveRole === 'parent' ? `, ${readerCount(bookshelf.readerCount)}` : ''}`}
          onPressIn={spring.onPressIn}
          onPressOut={spring.onPressOut}
          style={styles.cardTarget}>
          {({ pressed }) => (
            <MotionView style={[pressed && styles.pressed, spring.animatedStyle]}>
              <BookplateCard style={styles.shelfCard}>
                <View style={styles.cardHeading}>
                  <ChildAvatar
                    photoPath={bookshelf.childPhotoPath}
                    avatarKey={bookshelf.childAvatarKey}
                    fallbackLabel={bookshelf.childName ?? ''}
                    size={52}
                  />
                  <View style={styles.cardText}>
                    <ThemedText type="cardTitle" style={styles.bookshelfName}>{bookshelf.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {effectiveRole === 'parent'
                        ? `${bookshelfCount(bookshelf.storyCount)} · ${readerCount(bookshelf.readerCount)}`
                        : bookshelfCount(bookshelf.storyCount)}
                    </ThemedText>
                  </View>
                  <View style={styles.chevronBox}>
                    <GardenArtwork variant="icon-chevron" color={Palette.chestnut} />
                  </View>
                </View>
              </BookplateCard>
            </MotionView>
          )}
        </Pressable>
      </Link>
      <ShelfLedge style={styles.shelfLedge} />
    </View>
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
  screen: { flex: 1, backgroundColor: Palette.parchment },
  screenTransparent: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingVertical: SpacingScale.xxl,
  },
  content: { width: '100%', maxWidth: BookshelfMaxWidth, gap: SpacingScale.xl },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
  },
  heading: { flex: 1, gap: 2 },
  headerSprig: { width: 86, height: 52 },
  emptyState: { alignItems: 'center', padding: SpacingScale.xl, gap: SpacingScale.md },
  emptyArtwork: { width: 176, height: 98 },
  centered: { textAlign: 'center' },
  list: { gap: SpacingScale.cardGap },
  shelfList: { gap: SpacingScale.xl },
  shelfUnit: { gap: 0 },
  shelfCard: {
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingVertical: SpacingScale.lg,
    paddingHorizontal: SpacingScale.lg,
  },
  shelfLedge: {
    marginHorizontal: -4,
    marginTop: -2,
  },
  childSection: { gap: SpacingScale.cardGap },
  childHeadingTarget: {
    minHeight: SpacingScale.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairline,
    paddingBottom: SpacingScale.xs,
  },
  childHeading: { color: Palette.leaf },
  emptySectionCard: { padding: SpacingScale.md },
  primaryCtaWrap: { paddingTop: SpacingScale.xs },
  deletedSection: { gap: SpacingScale.md, paddingTop: SpacingScale.sm },
  deletedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
    padding: SpacingScale.md + 2,
  },
  deletedCopy: { flex: 1, gap: 2 },
  cardTarget: { minHeight: SpacingScale.touchTarget },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.md + 2 },
  cardText: { flex: 1, gap: 2 },
  bookshelfName: { color: Palette.leaf, fontSize: 22, lineHeight: 28 },
  chevronBox: { width: 18, height: 18 },
  errorText: { color: Palette.errorInk },
  pressed: { opacity: 0.96 },
});
