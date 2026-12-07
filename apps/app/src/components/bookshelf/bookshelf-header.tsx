import { Pressable, StyleSheet, View } from 'react-native';

import { ChildAvatar } from '@/components/avatar/child-avatar';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import type { FamilyAvatarKey } from '@/domain/family-setup';

/** Bookshelf header: tactile settings icon, botanical sprig, child medallion, and Cormorant title. */
export function BookshelfHeader({
  name,
  tagline = 'Stories from loved ones',
  childName,
  avatarKey,
  photoPath,
  onOpenSettings,
}: {
  name: string;
  /** Pass `null` to omit the tagline (Reader child section headings). */
  tagline?: string | null;
  childName?: string;
  avatarKey?: FamilyAvatarKey;
  photoPath?: string;
  onOpenSettings?: () => void;
}) {
  return (
    <View style={styles.container}>
      <View style={styles.artworkRow}>
        {onOpenSettings ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Parent settings"
            testID="bookshelf-settings"
            onPress={onOpenSettings}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsPressed]}>
            <View style={styles.settingsIcon}>
              <GardenArtwork variant="icon-settings" color={Palette.chestnut} />
            </View>
          </Pressable>
        ) : <View style={styles.settingsSpacer} />}
        {(photoPath || avatarKey || childName) ? (
          <ChildAvatar photoPath={photoPath} avatarKey={avatarKey} fallbackLabel={childName ?? ''} size={48} />
        ) : null}
        <GardenArtwork variant="sprig" style={styles.artwork} />
      </View>
      <ThemedText type="title" style={styles.title} accessibilityRole="header">
        {name}
      </ThemedText>
      {tagline ? (
        <ThemedText type="tagline" style={styles.tagline}>
          {tagline}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 2,
  },
  artworkRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SpacingScale.sm,
    marginBottom: SpacingScale.xs,
  },
  settingsButton: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
    marginRight: 'auto',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.pill,
    backgroundColor: Palette.vellum,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelEdge,
    ...Shadows?.vellumButton,
  },
  settingsPressed: {
    backgroundColor: Palette.vellumButton,
    transform: [{ translateY: 1 }],
  },
  settingsIcon: {
    width: 20,
    height: 20,
  },
  settingsSpacer: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
    marginRight: 'auto',
  },
  artwork: {
    width: 84,
    height: 50,
  },
  title: {
    color: Palette.leaf,
  },
  tagline: {
    marginTop: 2,
  },
});
