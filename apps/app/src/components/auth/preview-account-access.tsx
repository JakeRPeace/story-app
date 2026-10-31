import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';

/** Uses the selected provider; Supabase itself is restricted to dev/preview. */
export function PreviewAccountAccess() {
  const { provider, status, session, requestMagicLink, signOut } = useAuth();
  const [mode, setMode] = useState<'welcome' | 'create' | 'login'>('welcome');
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
        <>
          <View style={styles.signedIn}>
            <FamilyAvatarMark
              avatarKey={session?.identity.avatarKey}
              fallbackLabel={session?.identity.displayName ?? ''}
              size={32}
            />
            <ThemedText style={styles.signedInName}>Signed in as {session?.identity.displayName ?? 'your account'}</ThemedText>
          </View>
          <PlayerButton label="Sign out" disabled={busy} onPress={() => void act(signOut)} />
        </>
      ) : mode === 'welcome' ? (
        <>
          <ThemedText type="subtitle" accessibilityRole="header">Stories from the people who love them.</ThemedText>
          <ThemedText>Fill a Bookshelf with Stories from family and friends, wherever they are.</ThemedText>
          <PlayerButton label="Create an Account" variant="onMediaPrimary" onPress={() => setMode('create')} />
          <PlayerButton label="Log In" onPress={() => setMode('login')} />
        </>
      ) : (
        <>
          <ThemedText type="subtitle" accessibilityRole="header">
            {mode === 'create' ? 'Create an Account' : 'Log In'}
          </ThemedText>
          <ThemedText>We’ll email you a link to sign in.</ThemedText>
          <TextInput
            accessibilityLabel="Email address"
            testID="preview-sign-in-email"
            placeholder="Email address"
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
              await requestMagicLink(email.trim(), mode === 'create');
              setSent(true);
            })}
          />
          {sent && <ThemedText accessibilityLiveRegion="polite">Check your email for a sign-in link.</ThemedText>}
          <PlayerButton
            label={mode === 'create' ? 'Log In instead' : 'Create an Account instead'}
            variant="tertiary"
            disabled={busy}
            onPress={() => { setMode(mode === 'create' ? 'login' : 'create'); setSent(false); setError(false); }}
          />
          <PlayerButton
            label="Back"
            variant="tertiary"
            disabled={busy}
            onPress={() => { setMode('welcome'); setSent(false); setError(false); }}
          />
        </>
      )}
      {error && <ThemedText accessibilityLiveRegion="polite">{status === 'signed-in' ? 'We couldn’t sign you out. Try again.' : 'We couldn’t send your sign-in link. Try again.'}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SpacingScale.md },
  signedIn: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.sm },
  signedInName: { flex: 1 },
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
