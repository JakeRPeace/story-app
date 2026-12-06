import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { readerRowTestIdPart } from '@/components/readers/readers-screen';
import { PlayerLinkButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { Palette, Radii, SpacingScale } from '@/constants/theme';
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
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: addSafeAreaInset(SpacingScale.xl, insets.bottom) }]}>
        <ThemedText type="subtitle" accessibilityRole="header">Parent Settings</ThemedText>
        <ThemedText themeColor="textSecondary">The children in your Library.</ThemedText>
        {provider !== 'supabase' && (
          <ThemedText testID="settings-hosted-notice">
            Photo uploads and invite links need the hosted preview. In local or Expo Go demo mode you can still review each child.
          </ThemedText>
        )}
        {!hydrated ? <ThemedText>Opening your children…</ThemedText> : null}
        {hydrated && viewer?.role !== 'parent' ? (
          <ThemedText>Only a Parent can open these settings.</ThemedText>
        ) : null}
        {hydrated && viewer?.role === 'parent' && children.length === 0 ? (
          <ThemedText>Add a child to start a Bookshelf.</ThemedText>
        ) : null}
        <View style={styles.list}>
          {children.map((child) => (
            <Pressable
              key={child.id}
              accessibilityRole="button"
              accessibilityLabel={child.childName ? `Settings for ${child.childName}` : 'Child settings'}
              testID={`settings-child-${readerRowTestIdPart(child.id)}`}
              onPress={() => router.push({ pathname: '/settings/child/[id]', params: { id: child.id } })}
              style={styles.row}>
              <ChildAvatar
                photoPath={child.childPhotoPath}
                avatarKey={child.childAvatarKey}
                fallbackLabel={child.childName ?? ''}
              />
              <ThemedText type="smallBold">{child.childName ?? 'Your child'}</ThemedText>
            </Pressable>
          ))}
        </View>
        {provider === 'supabase' && viewer?.role === 'parent' ? (
          <PlayerLinkButton href="/child/new" label="+ Add a Child" testID="settings-add-child" variant="onMediaPrimary" />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.paper },
  content: { padding: SpacingScale.md, gap: SpacingScale.sm },
  list: { gap: SpacingScale.xs },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
    padding: SpacingScale.sm,
    borderRadius: Radii.lg,
    backgroundColor: Palette.white,
  },
});
