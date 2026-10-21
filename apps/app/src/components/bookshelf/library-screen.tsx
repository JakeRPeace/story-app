import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { useAppStories } from '@/data';
import { PreviewAccountAccess } from '@/components/auth/preview-account-access';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ProfileSetupCard } from '@/components/parent-setup/profile-setup-card';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { addSafeAreaInset } from '@/lib/safe-area-content';

const DevLoginPanel = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
  : null;

/** Your Library is the signed-in person's role-scoped Bookshelf collection. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { repository, loadError, retryLoad, hydrated } = useAppStories();
  const { session, provider, status, authLoadError, refresh } = useAuth();
  const viewer = resolveStoryViewer(session);
  const bookshelves = viewer ? repository.listBookshelves(viewer) : [];
  const needsProfile = provider === 'supabase' && !!session && session.identity.profileComplete === false;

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
              <ThemedText themeColor="textSecondary">Stories from loved ones</ThemedText>
            </View>
            <PreviewAccountAccess />
            {authLoadError ? (
              <View style={styles.emptyState}>
                <ThemedText>We couldn&apos;t load your account.</ThemedText>
                <PlayerButton label="Try again" testID="retry-account-access" onPress={() => { void refresh().catch(() => {}); }} />
              </View>
            ) : loadError ? (
              <View style={styles.list}>
                <ThemedText>We couldn&apos;t open Your Library.</ThemedText>
                <PlayerButton label="Try again" testID="retry-library" onPress={() => void retryLoad()} />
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
  bookshelfName: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  pressed: { opacity: 0.72 },
});
