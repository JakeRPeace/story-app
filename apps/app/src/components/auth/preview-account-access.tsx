import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { InsetField } from '@/components/ui/inset-field';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { Palette, SpacingScale } from '@/constants/theme';

/**
 * Pastoral Welcome book-cover & magic-link sign-in flow (docs/design/design-blueprint.md §6.1).
 */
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

  if (status === 'signed-in') {
    return (
      <BookplateCard tone="vellum" style={styles.signedInCard}>
        <View style={styles.signedInRow}>
          <FamilyAvatarMark
            avatarKey={session?.identity.avatarKey}
            fallbackLabel={session?.identity.displayName ?? ''}
            size={36}
          />
          <View style={styles.signedInCopy}>
            <ThemedText type="small" themeColor="textSecondary">Signed in</ThemedText>
            <ThemedText type="bodyMedium" numberOfLines={1}>
              {session?.identity.displayName ?? 'your account'}
            </ThemedText>
          </View>
          <PlayerButton
            label="Sign out"
            variant="onMediaSecondary"
            disabled={busy}
            onPress={() => void act(signOut)}
          />
        </View>
        {error ? (
          <NoticeBanner tone="error">
            <ThemedText accessibilityLiveRegion="polite" style={styles.errorText}>
              We couldn’t sign you out. Try again.
            </ThemedText>
          </NoticeBanner>
        ) : null}
      </BookplateCard>
    );
  }

  if (mode === 'welcome') {
    return (
      <View style={styles.welcomeStage}>
        <GardenArtwork variant="storybook" style={styles.welcomeArtwork} />
        <View style={styles.welcomeHeader}>
          <ThemedText type="hero" accessibilityRole="header" style={styles.centered}>
            Family Story
          </ThemedText>
          <ThemedText type="tagline" style={styles.centered}>
            Stories from the people who love them.
          </ThemedText>
        </View>
        <ThemedText style={styles.welcomeBody}>
          Fill a Bookshelf with Stories from family and friends, wherever they are.
        </ThemedText>
        <View style={styles.welcomeActions}>
          <PlayerButton
            label="Create an Account"
            variant="onMediaPrimary"
            fullWidth
            onPress={() => setMode('create')}
          />
          <PlayerButton
            label="Log In"
            variant="onMediaSecondary"
            fullWidth
            onPress={() => setMode('login')}
          />
        </View>
      </View>
    );
  }

  return (
    <BookplateCard framed style={styles.authCard}>
      <GardenArtwork variant="storybook" style={styles.authArtwork} />
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.centered}>
        {mode === 'create' ? 'Create an Account' : 'Log In'}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.centered}>
        We’ll email you a link to sign in.
      </ThemedText>
      <InsetField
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
      />
      <PlayerButton
        label={busy ? 'Sending…' : 'Send sign-in link'}
        variant="onMediaPrimary"
        fullWidth
        disabled={busy || !email.trim()}
        onPress={() => void act(async () => {
          await requestMagicLink(email.trim(), mode === 'create');
          setSent(true);
        })}
      />
      {sent ? (
        <NoticeBanner tone="info">
          <ThemedText accessibilityLiveRegion="polite" style={styles.infoText}>
            Check your email for a sign-in link.
          </ThemedText>
        </NoticeBanner>
      ) : null}
      {error ? (
        <NoticeBanner tone="error">
          <ThemedText accessibilityLiveRegion="polite" style={styles.errorText}>
            We couldn’t send your sign-in link. Try again.
          </ThemedText>
        </NoticeBanner>
      ) : null}
      <View style={styles.quietRow}>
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
      </View>
    </BookplateCard>
  );
}

const styles = StyleSheet.create({
  welcomeStage: {
    alignItems: 'center',
    paddingVertical: SpacingScale.xl,
    gap: SpacingScale.lg,
  },
  welcomeArtwork: {
    width: 196,
    height: 112,
  },
  welcomeHeader: {
    alignItems: 'center',
    gap: SpacingScale.xs,
  },
  welcomeBody: {
    textAlign: 'center',
    color: Palette.ink,
    maxWidth: 340,
  },
  welcomeActions: {
    width: '100%',
    gap: SpacingScale.md,
    marginTop: SpacingScale.sm,
  },
  authCard: {
    padding: SpacingScale.xl,
    gap: SpacingScale.md,
  },
  authArtwork: {
    width: 132,
    height: 74,
    alignSelf: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  signedInCard: {
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    gap: SpacingScale.sm,
  },
  signedInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
  },
  signedInCopy: {
    flex: 1,
    gap: 1,
  },
  infoText: {
    color: Palette.meadowInk,
  },
  errorText: {
    color: Palette.errorInk,
  },
  quietRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SpacingScale.sm,
  },
});
