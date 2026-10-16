import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';

/** Uses the selected provider; Supabase itself is restricted to dev/preview. */
export function PreviewAccountAccess() {
  const { provider, status, requestMagicLink, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);
  if (provider !== 'supabase' || status === 'loading') return null;

  async function act(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try { await operation(); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  return (
    <View style={styles.form}>
      {status === 'signed-in' ? (
        <PlayerButton label="Sign out" disabled={busy} onPress={() => void act(signOut)} />
      ) : (
        <>
          <ThemedText type="subtitle" accessibilityRole="header">Log In</ThemedText>
          <ThemedText>We&apos;ll email you a link to sign in.</ThemedText>
          <TextInput
            accessibilityLabel="Email"
            testID="preview-sign-in-email"
            placeholder="Email"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            editable={!busy}
            value={email}
            onChangeText={(value) => { setEmail(value); setSent(false); }}
            style={styles.input}
          />
          <PlayerButton
            label={busy ? 'Sending…' : 'Send sign-in link'}
            disabled={busy || !email.trim()}
            onPress={() => void act(async () => {
              await requestMagicLink(email.trim());
              setEmail('');
              setSent(true);
            })}
          />
          {sent && <ThemedText accessibilityLiveRegion="polite">Check your email for a sign-in link.</ThemedText>}
        </>
      )}
      {error && <ThemedText accessibilityLiveRegion="polite">We couldn&apos;t finish that. Please try again.</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SpacingScale.md },
  input: {
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    color: Palette.ink,
    backgroundColor: Palette.card,
    fontFamily: FontFamily.body,
  },
});
