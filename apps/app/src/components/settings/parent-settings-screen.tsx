import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { PlayerLinkButton } from '@/components/player/player-buttons';
import { readerRowTestIdPart } from '@/components/readers/readers-screen';
import { ThemedText } from '@/components/themed-text';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, Palette, SpacingScale, Tactile } from '@/constants/theme';
import { useAppStories } from '@/data';
import { addSafeAreaInset } from '@/lib/safe-area-content';

/** Parent overview of the children whose Bookshelves they own. */
export function ParentSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { session, provider } = useAuth();
  const { repository, hydrated } = useAppStories();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const children = viewer?.role === 'parent'
    ? repository.listBookshelves(viewer).filter((shelf) => !shelf.ownerId || shelf.ownerId === viewer.id)
    : [];

  return (
    <View style={styles.screen}>
      <PaperWash />
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom) },
          ]}>
          <View style={styles.content}>
            <View style={styles.headerRow}>
              <View style={styles.heading}>
                <ThemedText type="title" accessibilityRole="header">Parent Settings</ThemedText>
                <ThemedText type="tagline">The children in Your Library.</ThemedText>
              </View>
              <GardenArtwork variant="sprig" style={styles.sprig} />
            </View>
            {provider !== 'supabase' && (
              <NoticeBanner tone="warm">
                <ThemedText testID="settings-hosted-notice" type="small">
                  Adding photos and invite links need the hosted preview. In local or Expo Go demo mode you can still review each child.
                </ThemedText>
              </NoticeBanner>
            )}
            {!hydrated ? <ThemedText themeColor="textSecondary">Opening your children…</ThemedText> : null}
            {hydrated && viewer?.role !== 'parent' ? (
              <BookplateCard tone="vellum">
                <ThemedText>Only a Parent can open these settings.</ThemedText>
              </BookplateCard>
            ) : null}
            {hydrated && viewer?.role === 'parent' && children.length === 0 ? (
              <BookplateCard framed style={styles.emptyCard}>
                <GardenArtwork variant="storybook" style={styles.emptyArt} />
                <ThemedText themeColor="textSecondary" style={styles.centered}>
                  Add a child to start a Bookshelf.
                </ThemedText>
              </BookplateCard>
            ) : null}
            <View style={styles.list}>
              {children.map((child) => (
                <Pressable
                  key={child.id}
                  accessibilityRole="button"
                  accessibilityLabel={child.childName ? `Settings for ${child.childName}` : 'Child settings'}
                  testID={`settings-child-${readerRowTestIdPart(child.id)}`}
                  onPress={() => router.push({ pathname: '/settings/child/[id]', params: { id: child.id } })}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                  <ChildAvatar
                    photoPath={child.childPhotoPath}
                    avatarKey={child.childAvatarKey}
                    fallbackLabel={child.childName ?? ''}
                    size={48}
                  />
                  <View style={styles.rowCopy}>
                    <ThemedText type="cardTitle">{child.childName ?? 'Your child'}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">Photo, name, and invite link</ThemedText>
                  </View>
                  <View style={styles.chevron}>
                    <GardenArtwork variant="icon-chevron" color={Palette.chestnut} />
                  </View>
                </Pressable>
              ))}
            </View>
            {provider === 'supabase' && viewer?.role === 'parent' ? (
              <PlayerLinkButton
                href="/child/new"
                label="+ Add a Child"
                testID="settings-add-child"
                variant="onMediaPrimary"
                fullWidth
              />
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.parchment },
  safeArea: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingTop: SpacingScale.xl,
  },
  content: { width: '100%', maxWidth: BookshelfMaxWidth, gap: SpacingScale.xl },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: SpacingScale.md },
  heading: { flex: 1, gap: 2 },
  sprig: { width: 82, height: 48 },
  emptyCard: { alignItems: 'center', padding: SpacingScale.xl },
  emptyArt: { width: 156, height: 88 },
  centered: { textAlign: 'center' },
  list: { gap: SpacingScale.cardGap },
  row: {
    ...Tactile?.bookplateCard,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
  },
  rowPressed: {
    transform: [{ translateY: 1 }],
    opacity: 0.94,
  },
  rowCopy: { flex: 1, gap: 2 },
  chevron: { width: 18, height: 18 },
});
