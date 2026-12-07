import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { ThemedText } from '@/components/themed-text';
import { PlayerButton } from '@/components/player/player-buttons';
import { FamilyAvatarChoice } from '@/components/parent-setup/family-avatar-choice';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { FontFamily, Palette, SpacingScale, Tactile } from '@/constants/theme';
import { familyRepository } from '@/data';
import { isValidFamilyName, normalizeFamilyName } from '@/domain/family-setup';
import type { FamilyAvatarKey } from '@/domain/family-setup';

export function ProfileSetupCard({ userId }: { userId: string }) {
  const { refresh } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [avatarKey, setAvatarKey] = useState<FamilyAvatarKey>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const cleanName = normalizeFamilyName(displayName);

  async function save() {
    if (busy || !isValidFamilyName(cleanName, 80)) return;
    setBusy(true);
    setError(false);
    try {
      await familyRepository.saveProfile(userId, {
        displayName: cleanName,
        ...(avatarKey ? { avatarKey } : {}),
      });
      await refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card} testID="parent-profile-setup">
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.heading}>A little about you</ThemedText>
      <ThemedText>Choose the name loved ones will see beside your Stories.</ThemedText>
      <View style={styles.field}>
        <ThemedText style={styles.label}>Your name</ThemedText>
        <TextInput
          accessibilityLabel="Your name"
          testID="parent-profile-name"
          autoCapitalize="words"
          autoCorrect={false}
          editable={!busy}
          maxLength={80}
          onChangeText={setDisplayName}
          onSubmitEditing={() => void save()}
          placeholder="Your name"
          placeholderTextColor={Palette.muted}
          selectionColor={Palette.moss}
          returnKeyType="done"
          enterKeyHint="done"
          value={displayName}
          style={styles.input}
        />
      </View>
      <FamilyAvatarChoice value={avatarKey} onChange={setAvatarKey} label="Optional profile avatar" />
      <ThemedText style={styles.helper}>You can skip this and use your initials.</ThemedText>
      {error && (
        <NoticeBanner tone="error">
          <ThemedText style={styles.error}>We couldn’t save your profile. Try again.</ThemedText>
        </NoticeBanner>
      )}
      <PlayerButton
        label={busy ? 'Saving…' : 'Continue'}
        testID="save-parent-profile"
        variant="onMediaPrimary"
        fullWidth
        disabled={busy || !isValidFamilyName(cleanName, 80)}
        onPress={() => void save()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...Tactile?.bookplateCard,
    gap: SpacingScale.lg,
    padding: SpacingScale.xl,
  },
  heading: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
  field: { gap: SpacingScale.xs },
  label: { fontFamily: FontFamily.bodySemiBold, color: Palette.inkStrong },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
  },
  helper: { color: Palette.muted },
  error: { color: Palette.errorInk },
});
