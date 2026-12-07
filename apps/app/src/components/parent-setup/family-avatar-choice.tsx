import type { ReactNode } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { GardenArtwork, type GardenArtworkVariant } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { MotionView, usePressSpring } from '@/components/ui/motion';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { FAMILY_AVATARS, type FamilyAvatarKey } from '@/domain/family-setup';

const AVATAR_MEDALLION: Record<FamilyAvatarKey, GardenArtworkVariant> = {
  flower: 'medallion-wildflower',
  leaf: 'medallion-fern',
  bird: 'medallion-bird',
  book: 'medallion-book',
};

/** Bundled botanical medallion avatars (replacing raw emoji glyphs) framed in an heirloom brass-walnut ring. */
export function FamilyAvatarChoice({
  value,
  onChange,
  label = 'Optional avatar',
}: {
  value?: FamilyAvatarKey;
  onChange(value?: FamilyAvatarKey): void;
  label?: string;
}) {
  return (
    <View style={styles.group}>
      <ThemedText type="bodyMedium" style={styles.label}>{label}</ThemedText>
      <View style={styles.choices}>
        {FAMILY_AVATARS.map((avatar) => {
          const selected = value === avatar.key;
          return (
            <AvatarChoiceTile
              key={avatar.key}
              accessibilityLabel={`${avatar.label} avatar`}
              selected={selected}
              onPress={() => onChange(selected ? undefined : avatar.key)}>
              <FamilyAvatarMark avatarKey={avatar.key} fallbackLabel={avatar.label} size={42} />
              <ThemedText type="small" style={styles.choiceLabel}>{avatar.label}</ThemedText>
            </AvatarChoiceTile>
          );
        })}
        <AvatarChoiceTile
          accessibilityLabel="Use initials"
          selected={value === undefined}
          onPress={() => onChange(undefined)}>
          <View style={styles.initialsRing}>
            <View style={styles.initialsSurface}>
              <ThemedText style={styles.initials}>Aa</ThemedText>
            </View>
          </View>
          <ThemedText type="small" style={styles.choiceLabel}>Initials</ThemedText>
        </AvatarChoiceTile>
      </View>
    </View>
  );
}

function AvatarChoiceTile({
  accessibilityLabel,
  selected,
  onPress,
  children,
}: {
  accessibilityLabel: string;
  selected: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const spring = usePressSpring({ scaleTo: 0.95, translateY: 1.25 });
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}>
      {({ pressed }) => (
        <MotionView
          style={[
            styles.choice,
            selected && styles.selected,
            pressed && styles.pressed,
            spring.animatedStyle,
          ]}>
          {children}
        </MotionView>
      )}
    </Pressable>
  );
}

export function FamilyAvatarMark({
  avatarKey,
  fallbackLabel,
  size = 44,
  imageUrl,
}: {
  avatarKey?: FamilyAvatarKey;
  fallbackLabel: string;
  size?: number;
  imageUrl?: string;
}) {
  const ringPadding = size >= 64 ? 3 : 2;
  const innerSize = Math.max(16, size - ringPadding * 2 - 3);
  const initial = fallbackLabel.trim().slice(0, 1).toLocaleUpperCase();

  return (
    <View
      accessible={false}
      style={[
        styles.medallionFrame,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          padding: ringPadding,
        },
      ]}>
      {imageUrl ? (
        <Image
          accessible={false}
          source={{ uri: imageUrl }}
          style={{ width: innerSize, height: innerSize, borderRadius: innerSize / 2 }}
          contentFit="cover"
        />
      ) : avatarKey ? (
        <View
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
            overflow: 'hidden',
          }}>
          <GardenArtwork variant={AVATAR_MEDALLION[avatarKey]} />
        </View>
      ) : (
        <View
          style={[
            styles.initialInner,
            {
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
            },
          ]}>
          <ThemedText
            style={[
              styles.initialText,
              { fontSize: Math.max(12, Math.round(innerSize * 0.48)), lineHeight: Math.round(innerSize * 0.64) },
            ]}>
            {initial || '♡'}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SpacingScale.sm },
  label: { fontFamily: FontFamily.bodySemiBold, color: Palette.inkStrong },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: SpacingScale.sm },
  choice: {
    minWidth: 68,
    minHeight: SpacingScale.touchTarget + 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SpacingScale.xs,
    paddingVertical: SpacingScale.sm,
    paddingHorizontal: SpacingScale.sm,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelEdge,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
    ...Shadows?.vellumButton,
  },
  selected: {
    borderWidth: 2,
    borderColor: Palette.moss,
    borderBottomColor: Palette.moss,
    backgroundColor: Palette.meadowTint,
  },
  pressed: {
    opacity: 0.94,
  },
  medallionFrame: {
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    backgroundColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows?.vellumButton,
  },
  initialInner: {
    backgroundColor: Palette.biscuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: {
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.chestnut,
    textAlign: 'center',
  },
  initialsRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    padding: 2,
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    backgroundColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsSurface: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    backgroundColor: Palette.linenInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 17,
    lineHeight: 22,
    color: Palette.leaf,
  },
  choiceLabel: {
    fontSize: 13,
    lineHeight: 17,
    color: Palette.ink,
    fontFamily: FontFamily.bodyMedium,
  },
});
