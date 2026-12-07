import { Pressable, StyleSheet, View } from 'react-native';

import { ChildAvatar } from '@/components/avatar/child-avatar';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { MotionView, usePressSpring } from '@/components/ui/motion';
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
  const settingsSpring = usePressSpring({ scaleTo: 0.94, translateY: 1 });

  return (
    <View style={styles.container}>
      <View style={styles.artworkRow}>
        {(photoPath || avatarKey || childName) ? (
          <ChildAvatar photoPath={photoPath} avatarKey={avatarKey} fallbackLabel={childName ?? ''} size={52} />
        ) : <View style={styles.avatarSpacer} />}
        <View style={styles.rightCluster}>
          <GardenArtwork variant="sprig" style={styles.artwork} />
          {onOpenSettings ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={childName ? `Settings for ${childName}` : 'Bookshelf settings'}
              testID="bookshelf-settings"
              onPress={onOpenSettings}
              onPressIn={settingsSpring.onPressIn}
              onPressOut={settingsSpring.onPressOut}
              style={({ pressed }) => [styles.settingsTarget, pressed && styles.settingsPressed]}>
              <MotionView style={[styles.settingsButton, settingsSpring.animatedStyle]}>
                <View style={styles.settingsIcon}>
                  <GardenArtwork variant="icon-settings" color={Palette.chestnut} />
                </View>
              </MotionView>
            </Pressable>
          ) : null}
        </View>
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
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.sm,
    marginBottom: SpacingScale.xs,
  },
  avatarSpacer: {
    width: 1,
    height: 1,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  settingsTarget: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
  },
  settingsButton: {
    width: SpacingScale.touchTarget,
    height: SpacingScale.touchTarget,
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
  },
  settingsIcon: {
    width: 20,
    height: 20,
  },
  artwork: {
    width: 82,
    height: 48,
  },
  title: {
    color: Palette.leaf,
  },
  tagline: {
    marginTop: 2,
  },
});
