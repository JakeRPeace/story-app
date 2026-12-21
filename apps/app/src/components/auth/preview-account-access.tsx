import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { InsetField } from '@/components/ui/inset-field';
import { GentleFloat, StoryReveal } from '@/components/ui/motion';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { APP_NAME } from '@/constants/brand';
import { Palette, SpacingScale } from '@/constants/theme';

const storytimeLogo = require('../../../assets/images/icon.png');

const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AuthFeedback = 'generic' | 'invalid-email' | 'rate-limit';

const LOGIN_SENT_MESSAGE = 'If we have an account for that email, we sent a sign-in link.';

function authErrorMessage(kind: AuthFeedback): string {
  if (kind === 'invalid-email') return 'Please enter a valid email address.';
  if (kind === 'rate-limit') return 'Please wait a moment before requesting another sign-in link.';
  return 'We couldn’t send your sign-in link. Try again.';
}

/**
 * Pastoral Welcome book-cover & magic-link sign-in flow (docs/design/design-blueprint.md §6.1).
 * Once signed in, account management & sign-out live in the universal Account & Settings sheet.
 */
export function PreviewAccountAccess() {
  const { provider, status, requestMagicLink } = useAuth();
  const [mode, setMode] = useState<'welcome' | 'create' | 'login'>('welcome');
  const [email, setEmail] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [authError, setAuthError] = useState<AuthFeedback | null>(null);
  if (provider !== 'supabase' || status === 'loading' || status === 'signed-in') return null;

  const stackApi = Stack as unknown as { Header?: unknown; Title?: unknown; Toolbar?: { Button?: unknown } };
  const useNativeIosGlassBack =
    Platform.OS === 'ios' && Boolean(stackApi?.Header && stackApi?.Title && stackApi?.Toolbar?.Button);

  function handleBack() {
    if (busy) return;
    setMode('welcome');
    setSent(false);
    setAuthError(null);
  }

  async function handleSendLink() {
    if (sending.current) return;
    const trimmed = email.trim();
    if (!trimmed) return;
    if (!SIMPLE_EMAIL.test(trimmed)) {
      setAuthError('invalid-email');
      return;
    }
    sending.current = true;
    setBusy(true);
    setAuthError(null);
    try {
      await requestMagicLink(trimmed, mode === 'create');
      setSentEmail(trimmed);
      setSent(true);
    } catch (caught) {
      const code = caught && typeof caught === 'object' && 'authCode' in caught
        ? String((caught as { authCode?: unknown }).authCode ?? '')
        : '';
      // Same confirmation as a sent link, so Log In does not reveal which emails are registered.
      if (mode === 'login' && code === 'no-account') {
        setSentEmail(trimmed);
        setSent(true);
        return;
      }
      if (code === 'rate-limit' || code === 'invalid-email') {
        setAuthError(code);
      } else {
        setAuthError('generic');
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (mode === 'welcome') {
    return (
      <View style={styles.welcomeStage}>
        <StoryReveal distance={8} duration={380}>
          <GentleFloat amplitude={3}>
            <View style={styles.welcomeMedallion}>
              <Image source={storytimeLogo} accessibilityLabel={`${APP_NAME} birds forming an open book`} resizeMode="contain" style={styles.welcomeArtwork} />
            </View>
          </GentleFloat>
        </StoryReveal>
        <StoryReveal delay={70} distance={8} duration={340} style={styles.welcomeHeader}>
          <ThemedText type="hero" accessibilityRole="header" style={styles.centered}>
            {APP_NAME}
          </ThemedText>
          <ThemedText type="tagline" style={styles.centered}>
            Stories from the people who love them.
          </ThemedText>
        </StoryReveal>
        <StoryReveal delay={130} distance={8} duration={320}>
          <ThemedText style={styles.welcomeBody}>
            Fill a Bookshelf with Stories from family and friends, wherever they are.
          </ThemedText>
        </StoryReveal>
        <StoryReveal delay={190} distance={8} duration={320} style={styles.welcomeActions}>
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
        </StoryReveal>
      </View>
    );
  }

  return (
    <View style={[styles.authStage, useNativeIosGlassBack && styles.authStageIos]}>
      {useNativeIosGlassBack ? (
        <>
          <Stack.Header
            transparent
            style={{ backgroundColor: 'transparent', shadowColor: 'transparent', color: Palette.inkStrong }}
          />
          <Stack.Title>{''}</Stack.Title>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button
              icon="chevron.left"
              disabled={busy}
              accessibilityLabel="Back"
              onPress={handleBack}>
              Back
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      ) : (
        <View style={styles.fallbackBackRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="auth-back-button"
            disabled={busy}
            hitSlop={4}
            onPress={handleBack}
            style={({ pressed }) => [
              styles.fallbackBackButton,
              pressed && !busy && styles.fallbackBackPressed,
              busy && styles.fallbackBackDisabled,
            ]}>
            <View style={styles.fallbackBackIcon}>
              <GardenArtwork variant="icon-back" color={Palette.moss} />
            </View>
            <ThemedText type="smallBold" style={styles.fallbackBackLabel}>
              Back
            </ThemedText>
          </Pressable>
        </View>
      )}
      <StoryReveal key={mode} distance={8} duration={260}>
        <BookplateCard style={styles.authCard}>
          <GentleFloat amplitude={2.5}>
            <GardenArtwork variant="storybook" style={styles.authArtwork} />
          </GentleFloat>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.centered}>
            {mode === 'create' ? 'Create an Account' : 'Log In'}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {mode === 'create'
              ? 'Enter your email and we’ll send a magic link to get started — no password needed.'
              : 'We’ll email you a sign-in link — no password needed.'}
          </ThemedText>
          <InsetField
            accessibilityLabel="Email address"
            testID="preview-sign-in-email"
            placeholder="name@example.com"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="send"
            enterKeyHint="send"
            editable={!busy}
            value={email}
            onChangeText={(value) => { setEmail(value); setSent(false); setAuthError(null); }}
            onSubmitEditing={() => void handleSendLink()}
          />
          <PlayerButton
            label={busy ? 'Sending…' : sent ? 'Send another link' : 'Send sign-in link'}
            variant="onMediaPrimary"
            fullWidth
            disabled={busy || !email.trim()}
            onPress={() => void handleSendLink()}
          />
          {sent ? (
            <StoryReveal distance={6} duration={220}>
              <NoticeBanner tone="info" testID="preview-sign-in-sent">
                <ThemedText accessibilityLiveRegion="polite" style={styles.infoText}>
                  {mode === 'login'
                    ? LOGIN_SENT_MESSAGE
                    : `Check ${sentEmail || 'your email'} for a sign-in link. Open it on this device to continue.`}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Didn’t see it? Check your spam folder, or tap Send another link.
                </ThemedText>
              </NoticeBanner>
            </StoryReveal>
          ) : null}
          {authError ? (
            <StoryReveal distance={6} duration={220}>
              <NoticeBanner tone="error" testID="preview-sign-in-error">
                <ThemedText accessibilityLiveRegion="polite" style={styles.errorText}>
                  {authErrorMessage(authError)}
                </ThemedText>
              </NoticeBanner>
            </StoryReveal>
          ) : null}
          <View style={styles.quietRow}>
            <PlayerButton
              label={mode === 'create' ? 'Log In instead' : 'Create an Account instead'}
              variant="tertiary"
              disabled={busy}
              onPress={() => { setMode(mode === 'create' ? 'login' : 'create'); setSent(false); setAuthError(null); }}
            />
          </View>
        </BookplateCard>
      </StoryReveal>
    </View>
  );
}

const styles = StyleSheet.create({
  welcomeStage: {
    alignItems: 'center',
    paddingVertical: SpacingScale.xxl,
    gap: SpacingScale.lg,
  },
  welcomeMedallion: {
    width: 156,
    height: 156,
    borderRadius: 78,
    backgroundColor: Palette.vellum,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  welcomeArtwork: {
    width: 108,
    height: 108,
    borderRadius: 20,
  },
  welcomeHeader: {
    alignItems: 'center',
    gap: SpacingScale.xs,
  },
  welcomeBody: {
    textAlign: 'center',
    color: Palette.muted,
    maxWidth: 320,
  },
  welcomeActions: {
    width: '100%',
    gap: SpacingScale.sm + 2,
    marginTop: SpacingScale.sm,
  },
  authStage: {
    gap: SpacingScale.sm,
  },
  authStageIos: {
    paddingTop: SpacingScale.xxl + SpacingScale.md,
  },
  fallbackBackRow: {
    alignItems: 'flex-start',
  },
  fallbackBackButton: {
    minWidth: SpacingScale.touchTarget,
    minHeight: SpacingScale.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: SpacingScale.xs,
  },
  fallbackBackIcon: {
    width: 18,
    height: 18,
  },
  fallbackBackLabel: {
    color: Palette.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  fallbackBackPressed: {
    opacity: 0.68,
  },
  fallbackBackDisabled: {
    opacity: 0.48,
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
