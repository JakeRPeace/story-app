import { Pressable, StyleSheet, View } from 'react-native';

import { ChildAvatar } from '@/components/avatar/child-avatar';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale } from '@/constants/theme';
import type { FamilyAvatarKey } from '@/domain/family-setup';

/** Bookshelf header with the approved copy from PRD §9.4. */
export function BookshelfHeader({
  name,
  childName,
  avatarKey,
  photoPath,
  onOpenSettings,
}: {
  name: string;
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
            style={styles.settingsButton}>
            <ThemedText style={styles.settingsGlyph}>⚙</ThemedText>
          </Pressable>
        ) : <View style={styles.settingsSpacer} />}
        {(photoPath || avatarKey || childName) ? (
          <ChildAvatar photoPath={photoPath} avatarKey={avatarKey} fallbackLabel={childName ?? ''} size={44} />
        ) : null}
        <GardenArtwork variant="sprig" style={styles.artwork} />
      </View>
      <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
        {name}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.tagline}>
        Stories from loved ones
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 0,
  },
  artworkRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SpacingScale.xs,
  },
  settingsButton: {
    width: 44,
    height: 44,
    marginRight: 'auto',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsSpacer: {
    width: 44,
    height: 44,
    marginRight: 'auto',
  },
  settingsGlyph: {
    fontSize: 22,
    lineHeight: 28,
    color: Palette.sageButton,
  },
  artwork: {
    width: 76,
    height: 46,
  },
  title: {
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 32,
    lineHeight: 40,
    color: Palette.leaf,
  },
  tagline: {
    marginTop: SpacingScale.xs,
    fontSize: 15,
    lineHeight: 15 * 1.65,
    color: Palette.muted,
    fontFamily: FontFamily.bodyItalic,
  },
});
