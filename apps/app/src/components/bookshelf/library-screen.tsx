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
import { addSafeAreaInset } from '@/lib/safe-area-content';

const DevLoginPanel = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
  : null;

/** Your Library is the signed-in person's role-scoped Bookshelf collection. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { repository, loadError, retryLoad, hydrated } = useAppStories();
  const { session, provider, status } = useAuth();
  const viewer = resolveStoryViewer(session);
  const bookshelves = viewer ? repository.listBookshelves(viewer) : [];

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
            {loadError ? (
              <View style={styles.list}>
                <ThemedText>We couldn&apos;t open Your Library.</ThemedText>
                <PlayerButton label="Try again" testID="retry-library" onPress={() => void retryLoad()} />
              </View>
            ) : !viewer ? (
              <ThemedText testID="library-auth-state">
                {status === 'loading' ? 'Checking your sign-in…' : 'Sign in to see Your Library.'}
              </ThemedText>
            ) : !hydrated ? (
              <ThemedText>Opening Your Library…</ThemedText>
            ) : bookshelves.length === 0 ? (
              <ThemedText>Your Bookshelves will appear here.</ThemedText>
            ) : (
              <View style={styles.list}>
                {bookshelves.map((bookshelf) => (
                  <Link key={bookshelf.id} href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} asChild>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`${bookshelf.name}, ${bookshelfCount(bookshelf.storyCount)}${(bookshelf.viewerRole ?? viewer.role) === 'parent' ? `, ${readerCount(bookshelf.readerCount)}` : ''}`}
                      style={({ pressed }) => [styles.cardTarget, pressed && styles.pressed]}>
                      <ThemedView type="backgroundElement" style={styles.card}>
                        <ThemedText type="subtitle" style={styles.bookshelfName}>{bookshelf.name}</ThemedText>
                        <ThemedText themeColor="textSecondary">
                          {(bookshelf.viewerRole ?? viewer.role) === 'parent'
                            ? `${bookshelfCount(bookshelf.storyCount)} · ${readerCount(bookshelf.readerCount)}`
                            : bookshelfCount(bookshelf.storyCount)}
                        </ThemedText>
                      </ThemedView>
                    </Pressable>
                  </Link>
                ))}
              </View>
            )}
            {viewer?.role === 'reader' && bookshelves.length > 0 && (
              <PlayerLinkButton
                href="/record"
                label="Record a Story"
                testID="library-record-story"
                variant="onMediaPrimary"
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
  bookshelfName: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  pressed: { opacity: 0.72 },
});
