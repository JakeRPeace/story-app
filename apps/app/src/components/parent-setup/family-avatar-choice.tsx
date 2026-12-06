import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { FAMILY_AVATARS, type FamilyAvatarKey } from '@/domain/family-setup';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';

const AVATAR_SURFACE: Record<FamilyAvatarKey, string> = {
  flower: Palette.blushWash,
  leaf: Palette.sageWash,
  bird: Palette.butterWash,
  book: Palette.green,
};

/** Bundled decorative avatars keep family photos out of cloud storage in v1. */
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
      <ThemedText style={styles.label}>{label}</ThemedText>
      <View style={styles.choices}>
        {FAMILY_AVATARS.map((avatar) => {
          const selected = value === avatar.key;
          return (
            <Pressable
              key={avatar.key}
              accessibilityRole="radio"
              accessibilityLabel={`${avatar.label} avatar`}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(selected ? undefined : avatar.key)}
              style={[styles.choice, selected && styles.selected]}>
              <View style={[styles.symbolSurface, { backgroundColor: AVATAR_SURFACE[avatar.key] }]}>
                <ThemedText style={styles.symbol}>{avatar.symbol}</ThemedText>
              </View>
              <ThemedText style={styles.choiceLabel}>{avatar.label}</ThemedText>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="radio"
          accessibilityLabel="Use initials"
          accessibilityState={{ checked: value === undefined }}
          onPress={() => onChange(undefined)}
          style={[styles.choice, value === undefined && styles.selected]}>
          <View style={[styles.symbolSurface, styles.initialsSurface]}>
            <ThemedText style={styles.initials}>Aa</ThemedText>
          </View>
          <ThemedText style={styles.choiceLabel}>Initials</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

export function FamilyAvatarMark({ avatarKey, fallbackLabel, size = 42, imageUrl }: {
  avatarKey?: FamilyAvatarKey;
  fallbackLabel: string;
  size?: number;
  imageUrl?: string;
}) {
  const avatar = FAMILY_AVATARS.find((item) => item.key === avatarKey);
  if (imageUrl) {
    return (
      <Image
        accessible={false}
        source={{ uri: imageUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
      />
    );
  }
  return (
    <View
      accessible={false}
      style={[
        styles.mark,
        { width: size, height: size, borderRadius: size / 2 },
        { backgroundColor: avatarKey ? AVATAR_SURFACE[avatarKey] : Palette.paper },
      ]}>
      <ThemedText style={[styles.markSymbol, { fontSize: size * 0.46, lineHeight: size * 0.66 }]}>
        {avatar?.symbol ?? (fallbackLabel.trim().slice(0, 1).toLocaleUpperCase() || '♡')}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SpacingScale.sm },
  label: { fontFamily: FontFamily.bodySemiBold },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: SpacingScale.xs },
  choice: {
    minWidth: 64,
    minHeight: SpacingScale.touchTarget + 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: SpacingScale.xs,
    paddingVertical: SpacingScale.xs,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: Radii.md,
  },
  selected: { borderColor: Palette.leafLine, backgroundColor: Palette.paper },
  mark: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Palette.cardBorder },
  markSymbol: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  symbolSurface: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbol: { color: Palette.leaf, fontSize: 22, lineHeight: 28 },
  initialsSurface: { backgroundColor: Palette.paper, borderWidth: 1, borderColor: Palette.cardBorder },
  initials: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold, fontSize: 16 },
  choiceLabel: { color: Palette.ink, fontSize: 13, lineHeight: 18 },
});
