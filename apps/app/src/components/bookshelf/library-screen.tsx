import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PreviewAccountAccess } from '@/components/auth/preview-account-access';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { DevLoginPanel } from '@/components/dev/optional-dev-login';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { ProfileSetupCard } from '@/components/parent-setup/profile-setup-card';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { GentleFloat, MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { useAppStories } from '@/data';
import { resolveBookshelfCapabilities } from '@/data/bookshelf-capabilities';
import { reportClientFailure } from '@/data/client-failure-reporting';
import { countNewStoriesForViewer, EMPTY_SEEN_STORIES, getCachedSeenStoryIds, loadSeenStoryIds } from '@/data/story-seen-state';
import type { BookshelfSummary, DeletedStorySummary } from '@/data/story-repository';
import type { FamilyAvatarKey } from '@/domain/family-setup';
import { addSafeAreaInset } from '@/lib/safe-area-content';

/** Your Library is the unified home for every Bookshelf the signed-in person owns or reads to. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { repository, loadError, retryLoad, hydrated } = useAppStories();
  const { session, provider, status, authLoadError, refresh } = useAuth();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const bookshelves = viewer ? repository.listBookshelves(viewer) : [];
  const ownedBookshelves = bookshelves.filter((shelf) => resolveBookshelfCapabilities(shelf, viewer).canManage);
  const invitedBookshelves = bookshelves.filter((shelf) => !resolveBookshelfCapabilities(shelf, viewer).canManage);
  const hasBothGroups = ownedBookshelves.length > 0 && invitedBookshelves.length > 0;
  const canRecordAny = bookshelves.some((shelf) => resolveBookshelfCapabilities(shelf, viewer).canRecordStory);
  const needsProfile = provider === 'supabase' && !!session && session.identity.profileComplete === false;
  const showWelcomeCover = provider === 'supabase' && !viewer && status !== 'loading' && status !== 'signed-in' && !authLoadError && !loadError;
  const [deletedStoriesState, setDeletedStoriesState] = useState<{ viewerId: string; rows: DeletedStorySummary[] }>({ viewerId: '', rows: [] });
  const [deletedErrorState, setDeletedErrorState] = useState<{ viewerId: string; message: string }>({ viewerId: '', message: '' });
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [deletedNow, setDeletedNow] = useState(() => Date.now());
  const [seenStories, setSeenStories] = useState<Readonly<Record<string, true>>>(EMPTY_SEEN_STORIES);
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
    } catch (error) {
      reportClientFailure({ source: 'library.remote', phase: 'listDeletedStories', error });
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
    let active = true;
    setSeenStories(getCachedSeenStoryIds(viewer.id));
    void loadSeenStoryIds(viewer.id).then((ids) => {
      if (active) setSeenStories(ids);
    }).catch(() => {});
    void refreshDeletedStories();
    return () => {
      active = false;
      deletedRequest.current += 1;
    };
  }, [hydrated, viewer, refreshDeletedStories]));

  const restoreDeletedStory = async (story: DeletedStorySummary) => {
    if (!viewer || restoringId) return;
    setRestoringId(story.id);
    setDeletedErrorState({ viewerId: viewer.id, message: '' });
    try {
      await repository.restoreDeletedStory(story.id, viewer);
      await refreshDeletedStories();
    } catch (error) {
      reportClientFailure({ source: 'library.remote', phase: 'restoreDeletedStory', error });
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
  const newCountForShelf = (bookshelf: BookshelfSummary, canManage: boolean) =>
    canManage && viewer && typeof repository.listStories === 'function'
      ? countNewStoriesForViewer(repository.listStories(bookshelf.id, viewer), viewer.id, seenStories)
      : 0;

  return (
    <ThemedView style={styles.screen}>
      <PaperWash />
      <SafeAreaView style={styles.screenTransparent} edges={['left', 'right']}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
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
                  <ThemedText type="tagline">Stories from loved ones</ThemedText>
                </View>
                <View style={styles.headerActions}>
                  {session ? (
                    <LibraryAccountButton
                      displayName={session.identity.displayName}
                      avatarKey={session.identity.avatarKey}
                      onPress={() => router.push('/settings')}
                    />
                  ) : null}
                </View>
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
                      Create a Bookshelf for your child, or open an invitation link from family to start reading.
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
                      Create a Bookshelf for your child, or open an invitation link from family to start reading.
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
            ) : hasBothGroups ? (
              <View style={styles.groupedSections} testID="library-bookshelves">
                <View style={styles.sectionBlock} testID="library-owned-bookshelves">
                  <ThemedText type="subtitle" accessibilityRole="header" style={styles.sectionHeading}>
                    Your Children
                  </ThemedText>
                  <View style={styles.shelfList}>
                    {ownedBookshelves.map((bookshelf, index) => (
                      <StoryReveal key={bookshelf.id} delay={Math.min(index * 55, 275)} distance={10} duration={320}>
                        <LibraryBookshelfUnit bookshelf={bookshelf} canManage newCount={newCountForShelf(bookshelf, true)} index={index} />
                      </StoryReveal>
                    ))}
                  </View>
                </View>
                <View style={styles.sectionBlock} testID="library-invited-bookshelves">
                  <ThemedText type="subtitle" accessibilityRole="header" style={styles.sectionHeading}>
                    Reading For
                  </ThemedText>
                  <View style={styles.shelfList}>
                    {invitedBookshelves.map((bookshelf, index) => (
                      <StoryReveal key={bookshelf.id} delay={Math.min((ownedBookshelves.length + index) * 55, 275)} distance={10} duration={320}>
                        <LibraryBookshelfUnit bookshelf={bookshelf} canManage={false} newCount={0} index={ownedBookshelves.length + index} />
                      </StoryReveal>
                    ))}
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.shelfList} testID="library-bookshelves">
                {bookshelves.map((bookshelf, index) => {
                  const canManage = resolveBookshelfCapabilities(bookshelf, viewer).canManage;
                  return (
                    <StoryReveal key={bookshelf.id} delay={Math.min(index * 55, 275)} distance={10} duration={320}>
                      <LibraryBookshelfUnit bookshelf={bookshelf} canManage={canManage} newCount={newCountForShelf(bookshelf, canManage)} index={index} />
                    </StoryReveal>
                  );
                })}
              </View>
            )}
            {viewer && canRecordAny && (
              <View style={styles.primaryCtaWrap}>
                <PlayerLinkButton
                  href="/record"
                  label="Record a Story"
                  testID="library-record-story"
                  variant="onMediaPrimary"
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

function LibraryAccountButton({
  displayName,
  avatarKey,
  onPress,
}: {
  displayName: string;
  avatarKey?: FamilyAvatarKey;
  onPress: () => void;
}) {
  const spring = usePressSpring({ scaleTo: 0.94, translateY: 1 });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Account and settings"
      testID="library-account-button"
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}
      style={({ pressed }) => [styles.accountTarget, pressed && styles.pressed]}>
      <MotionView style={[styles.accountButton, spring.animatedStyle]}>
        <FamilyAvatarMark avatarKey={avatarKey} fallbackLabel={displayName} size={40} />
      </MotionView>
    </Pressable>
  );
}

function LibraryBookshelfUnit({
  bookshelf,
  canManage,
  newCount = 0,
  index = 0,
}: {
  bookshelf: BookshelfSummary;
  canManage: boolean;
  newCount?: number;
  index?: number;
}) {
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.5 });
  const isSageCard = index % 2 === 1;
  const count = bookshelf.storyCount ?? 0;
  const metaText = canManage
    ? `${bookshelfCount(count)} · ${readerCount(bookshelf.readerCount)}`
    : count > 0
      ? `${bookshelfCount(count)} by you`
      : 'Ready for your first Story';
  const a11ySummary = canManage
    ? `${bookshelf.name}, ${bookshelfCount(count)}, ${readerCount(bookshelf.readerCount)}${newCount > 0 ? `, ${newCount} new` : ''}`
    : `${bookshelf.name}, ${metaText}`;

  return (
    <View style={styles.shelfUnit}>
      <Link href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={a11ySummary}
          onPressIn={spring.onPressIn}
          onPressOut={spring.onPressOut}
          style={({ pressed }) => [styles.cardTarget, pressed && styles.pressed]}>
          <MotionView style={spring.animatedStyle}>
            <BookplateCard style={[styles.shelfCard, isSageCard ? styles.shelfCardSage : styles.shelfCardCream]}>
              <View style={styles.cardHeading}>
                <ChildAvatar
                  photoPath={bookshelf.childPhotoPath}
                  avatarKey={bookshelf.childAvatarKey}
                  fallbackLabel={bookshelf.childName ?? ''}
                  size={48}
                />
                <View style={styles.cardText}>
                  <View style={styles.titleRow}>
                    <ThemedText type="cardTitle" style={styles.bookshelfName}>{bookshelf.name}</ThemedText>
                    {canManage && newCount > 0 ? (
                      <View style={styles.newPill}>
                        <View style={styles.newDot} />
                        <ThemedText type="smallBold" style={styles.newPillText}>{`${newCount} New`}</ThemedText>
                      </View>
                    ) : null}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {metaText}
                  </ThemedText>
                </View>
                <View style={styles.chevronBox}>
                  <GardenArtwork variant="icon-chevron" color={Palette.muted} />
                </View>
              </View>
            </BookplateCard>
          </MotionView>
        </Pressable>
      </Link>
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  accountTarget: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountButton: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.vellum,
    borderWidth: 1,
    borderColor: Palette.hairline,
    ...Shadows?.vellumButton,
  },
  emptyState: { alignItems: 'center', padding: SpacingScale.xl, gap: SpacingScale.md },
  emptyArtwork: { width: 176, height: 98 },
  centered: { textAlign: 'center' },
  groupedSections: { gap: SpacingScale.xl + 4 },
  sectionBlock: { gap: SpacingScale.md },
  sectionHeading: {
    color: Palette.muted,
    fontFamily: FontFamily.bodyBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
  },
  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SpacingScale.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.blushSoft,
    borderWidth: 1,
    borderColor: Palette.blushBorder,
  },
  newDot: {
    width: 6,
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.rose,
  },
  newPillText: {
    color: Palette.thumbPersonalInk,
    fontSize: 11,
    lineHeight: 14,
  },
  shelfList: { gap: SpacingScale.md },
  shelfUnit: { gap: 0 },
  shelfCard: {
    borderRadius: 15,
    paddingVertical: SpacingScale.md + 4,
    paddingHorizontal: SpacingScale.lg,
  },
  shelfCardCream: {
    backgroundColor: Palette.vellum,
    borderColor: Palette.bevelEdge,
  },
  shelfCardSage: {
    backgroundColor: Palette.sageSoft,
    borderColor: Palette.sageWash,
  },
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
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.md },
  cardText: { flex: 1, gap: 2 },
  bookshelfName: { color: Palette.inkStrong, fontSize: 16, lineHeight: 22 },
  chevronBox: { width: 18, height: 18 },
  errorText: { color: Palette.errorInk },
  pressed: { opacity: 0.96 },
});
