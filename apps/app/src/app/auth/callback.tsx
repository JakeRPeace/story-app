import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { getSupabaseClient } from '@/data/supabase-client';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import * as Linking from 'expo-linking';

type CallbackStatus = 'loading' | 'complete' | 'error' | 'accept-error' | 'expired-invitation' | 'declined-invitation' | 'invitation-confirm' | 'invite-signin' | 'signin-sent';

function clearBrowserCodeParam() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('invitation');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

let bookshelfRedirectTimer: ReturnType<typeof setTimeout> | undefined;
let callbackStatusAfterCodeClear: CallbackStatus | undefined;

function scheduleBookshelfRedirect() {
  if (bookshelfRedirectTimer) clearTimeout(bookshelfRedirectTimer);
  bookshelfRedirectTimer = setTimeout(() => {
    bookshelfRedirectTimer = undefined;
    clearBrowserCodeParam();
    callbackStatusAfterCodeClear = undefined;
    router.replace('/');
  }, 300);
}

export default function AuthCallbackScreen() {
  const { code: codeParam, token_hash: tokenHashParam, type: typeParam, invitation: invitationParam } =
    useLocalSearchParams<{ code?: string | string[]; token_hash?: string | string[]; type?: string | string[]; invitation?: string | string[] }>();
  const code = Array.isArray(codeParam) ? codeParam[0] : codeParam;
  const tokenHash = Array.isArray(tokenHashParam) ? tokenHashParam[0] : tokenHashParam;
  const verificationType = Array.isArray(typeParam) ? typeParam[0] : typeParam;
  const incomingInvitationToken = Array.isArray(invitationParam) ? invitationParam[0] : invitationParam;
  const [invitationToken, setInvitationToken] = useState(incomingInvitationToken);
  const hasAuthParam = codeParam !== undefined || tokenHashParam !== undefined;
  const [exchangeStatus, setExchangeStatus] = useState<CallbackStatus>(() =>
    code || tokenHash ? 'loading' : invitationToken ? 'loading' : callbackStatusAfterCodeClear ?? 'error');
  const [email, setEmail] = useState('');
  const [signInError, setSignInError] = useState('');
  const [sendingSignInLink, setSendingSignInLink] = useState(false);
  const status = exchangeStatus;

  useEffect(() => {
    if (!incomingInvitationToken) return;
    // Keep the capability in component memory only. Remove it from browser history
    // and the native route params before rendering the confirmation state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInvitationToken((current) => current ?? incomingInvitationToken);
    router.setParams({ invitation: undefined });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('invitation');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, [incomingInvitationToken]);

  useEffect(() => {
    const clearCodeFromUrl = () => {
      router.replace('/auth/callback');
      clearBrowserCodeParam();
    };

    if (!hasAuthParam) {
      if (!invitationToken) return;
      let active = true;
      void (async () => {
        try {
          const client = await getSupabaseClient();
          const { data, error } = await client.auth.getSession();
          if (error) throw new Error();
          if (!data.session) {
            if (active) setExchangeStatus('invite-signin');
            return;
          }
          if (active) setExchangeStatus('invitation-confirm');
        } catch {
          if (active) {
            callbackStatusAfterCodeClear = 'accept-error';
            setExchangeStatus('accept-error');
          }
        }
      })();
      return () => { active = false; };
    }

    if (!code && (!tokenHash || (verificationType !== 'invite' && verificationType !== 'magiclink'))) {
      callbackStatusAfterCodeClear = 'error';
      clearCodeFromUrl();
      return;
    }

    let active = true;
    let authenticated = false;

    void (async () => {
      try {
        const client = await getSupabaseClient();
        const authResult = code
          ? await client.auth.exchangeCodeForSession(code)
          : await client.auth.verifyOtp({ token_hash: tokenHash!, type: verificationType as 'invite' | 'magiclink' });
        if (authResult.error) throw new Error('Sign-in link could not be completed');
        authenticated = true;
        if (!active) return;

        if (invitationToken) {
          callbackStatusAfterCodeClear = 'invitation-confirm';
          setExchangeStatus('invitation-confirm');
          if (Platform.OS === 'web') clearBrowserCodeParam();
          return;
        }

        callbackStatusAfterCodeClear = 'complete';
        setExchangeStatus('complete');
        scheduleBookshelfRedirect();
        clearCodeFromUrl();
      } catch {
        if (active) {
          const status: CallbackStatus = invitationToken
            ? authenticated ? 'accept-error' : 'invite-signin'
            : 'error';
          callbackStatusAfterCodeClear = status;
          setExchangeStatus(status);
          if (!invitationToken) clearCodeFromUrl();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [code, hasAuthParam, invitationToken, tokenHash, verificationType]);


  async function sendSignInLink() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setSignInError('Enter a valid email address.');
      return;
    }
    if (!invitationToken || sendingSignInLink) return;
    setSendingSignInLink(true);
    setSignInError('');
    try {
      const client = await getSupabaseClient();
      const callback = resolveAuthRedirectUrl(
        process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL,
        () => Linking.createURL('/auth/callback', { isTripleSlashed: true }),
        __DEV__,
      );
      const redirect = new URL(callback);
      redirect.searchParams.set('invitation', invitationToken);
      const { error } = await client.auth.signInWithOtp({
        email: normalizedEmail,
        options: { emailRedirectTo: redirect.toString(), shouldCreateUser: true },
      });
      if (error) throw new Error();
      setExchangeStatus('signin-sent');
    } catch {
      setSignInError('We couldn’t send a sign-in link. Check the email address and try again.');
      setExchangeStatus('invite-signin');
    } finally {
      setSendingSignInLink(false);
    }
  }

  async function switchAccount() {
    try {
      const client = await getSupabaseClient();
      await client.auth.signOut();
      setExchangeStatus('invite-signin');
    } catch {
      setSignInError('Sign out before continuing with the invited email address.');
    }
  }

  async function acceptInvitation() {
    if (!invitationToken || sendingSignInLink) return;
    setSendingSignInLink(true);
    setSignInError('');
    try {
      const client = await getSupabaseClient();
      const { error } = await client.functions.invoke('reader-invitations', {
        body: { action: 'accept', token: invitationToken },
      });
      if (error) {
        const response = error.context instanceof Response ? await error.context.clone().json().catch(() => ({})) as { code?: string } : {};
        if (response.code === 'INVITATION_UNAVAILABLE') {
          setExchangeStatus('expired-invitation');
          return;
        }
        if (response.code === 'EMAIL_MISMATCH') {
          setExchangeStatus('accept-error');
          return;
        }
        throw new Error();
      }
      callbackStatusAfterCodeClear = 'complete';
      setExchangeStatus('complete');
      scheduleBookshelfRedirect();
      if (Platform.OS === 'web') clearBrowserCodeParam();
    } catch {
      setSignInError('We couldn’t confirm acceptance. No Bookshelf access was changed. Try again.');
    } finally {
      setSendingSignInLink(false);
    }
  }

  async function declineInvitation() {
    if (!invitationToken || sendingSignInLink) return;
    setSendingSignInLink(true);
    setSignInError('');
    try {
      const client = await getSupabaseClient();
      const { error } = await client.functions.invoke('reader-invitations', {
        body: { action: 'decline', token: invitationToken },
      });
      if (error) throw new Error();
      setExchangeStatus('declined-invitation');
      callbackStatusAfterCodeClear = 'declined-invitation';
    } catch {
      setSignInError('We couldn’t decline this invitation. No Bookshelf access was changed. Try again.');
    } finally {
      setSendingSignInLink(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="title" style={styles.title}>
          Finishing sign-in
        </ThemedText>
        {status === 'loading' ? (
          <ActivityIndicator color={Palette.sageButton} />
        ) : null}
        <ThemedText accessibilityLiveRegion="polite" style={styles.status}>
          {status === 'loading'
            ? 'Checking your sign-in link…'
            : status === 'complete'
              ? invitationToken
                ? 'Invitation accepted. Opening your Bookshelf…'
                : 'You’re signed in. Opening your Bookshelf…'
              : status === 'invitation-confirm'
                ? 'Please confirm that you want to accept this Reader invitation. You will get access to this Bookshelf after you accept.'
                : status === 'expired-invitation'
                  ? 'This invitation expired or is no longer available. Ask the Parent to send a new invitation.'
                  : status === 'declined-invitation'
                    ? 'You declined this invitation. You have no access to the Bookshelf. The Parent can send a new invitation if you change your mind.'
                : status === 'accept-error'
                ? 'This invitation could not be accepted with the signed-in account. Use the invited email address and try again.'
                : status === 'invite-signin'
                  ? 'Enter the email address that received this invitation. We’ll send a sign-in link so you can accept it.'
                  : status === 'signin-sent'
                    ? `Check ${email.trim()} for a sign-in link. The invitation remains valid for seven days.`
                    : 'We couldn’t complete this sign-in link. Request a new link and try again.'}
        </ThemedText>
        {status === 'invitation-confirm' ? (
          <View style={styles.signInForm}>
            {signInError ? <ThemedText accessibilityLiveRegion="polite">{signInError}</ThemedText> : null}
            <Pressable accessibilityRole="button" onPress={() => void acceptInvitation()} disabled={sendingSignInLink} style={styles.button}>
              <ThemedText style={styles.buttonText}>{sendingSignInLink ? 'Accepting…' : 'Accept Invitation'}</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void declineInvitation()} disabled={sendingSignInLink} style={[styles.button, styles.secondaryButton]}>
              <ThemedText style={[styles.buttonText, styles.secondaryButtonText]}>Decline Invitation</ThemedText>
            </Pressable>
          </View>
        ) : null}
        {(status === 'invite-signin' || status === 'signin-sent' || status === 'accept-error') ? (
          <View style={styles.signInForm}>
            {status === 'accept-error' ? (
              <Pressable accessibilityRole="button" onPress={() => void switchAccount()} style={styles.button}>
                <ThemedText style={styles.buttonText}>Use the invited email</ThemedText>
              </Pressable>
            ) : null}
            {status !== 'accept-error' ? (
              <>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="name@example.com"
                  placeholderTextColor={Palette.muted}
                  accessibilityLabel="Invited email address"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!sendingSignInLink}
                  style={styles.emailInput}
                />
                {signInError ? <ThemedText accessibilityLiveRegion="polite">{signInError}</ThemedText> : null}
                <Pressable accessibilityRole="button" onPress={() => void sendSignInLink()} disabled={sendingSignInLink} style={styles.button}>
                  <ThemedText style={styles.buttonText}>{sendingSignInLink ? 'Sending…' : status === 'signin-sent' ? 'Send another link' : 'Send sign-in link'}</ThemedText>
                </Pressable>
              </>
            ) : null}
          </View>
        ) : null}
        {status === 'error' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              callbackStatusAfterCodeClear = undefined;
              router.replace('/');
            }}
            style={styles.button}>
            <ThemedText style={styles.buttonText}>Return to Bookshelf</ThemedText>
          </Pressable>
        ) : null}
        {status === 'expired-invitation' ? (
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
            <ThemedText style={styles.buttonText}>Ask for a new invitation</ThemedText>
          </Pressable>
        ) : null}
        {status === 'declined-invitation' ? (
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
            <ThemedText style={styles.buttonText}>Return to Bookshelf</ThemedText>
          </Pressable>
        ) : null}
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: Palette.page,
    paddingHorizontal: SpacingScale.gutter,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    alignItems: 'center',
    gap: SpacingScale.lg,
    padding: SpacingScale.xl,
    borderColor: Palette.cardBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.xl,
  },
  title: {
    color: Palette.leaf,
    textAlign: 'center',
  },
  status: {
    color: Palette.ink,
    textAlign: 'center',
  },
  button: {
    minHeight: SpacingScale.touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: SpacingScale.lg,
    backgroundColor: Palette.sageButton,
    borderRadius: Radii.md,
  },
  signInForm: {
    alignSelf: 'stretch',
    gap: SpacingScale.md,
  },
  emailInput: {
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.md,
    backgroundColor: Palette.white,
    borderColor: Palette.cardBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.md,
    color: Palette.ink,
  },
  buttonText: {
    color: Palette.white,
    fontFamily: FontFamily.bodySemiBold,
    textAlign: 'center',
  },
  secondaryButton: {
    backgroundColor: Palette.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.cardBorder,
  },
  secondaryButtonText: {
    color: Palette.ink,
  },
});
