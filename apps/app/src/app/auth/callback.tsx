import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { getSupabaseClient } from '@/data/supabase-client';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import { cleanCallbackUrl, clearPendingInvitation, declineFailureMapsToExpiredInvitation, loadPendingInvitation, parseInvitationFragment, savePendingInvitation, type PendingInvitationStorage } from '@/auth/pending-invitation';
import { sanitizeSecureStoreKey } from '@/data/secure-store-adapter';
import * as Linking from 'expo-linking';

type CallbackStatus = 'loading' | 'complete' | 'error' | 'accept-error' | 'expired-invitation' | 'declined-invitation' | 'invitation-confirm' | 'invite-signin' | 'signin-sent';

function getPendingInvitationStorage(): PendingInvitationStorage {
  if (Platform.OS === 'web') {
    // Magic links open in a new tab, so localStorage survives the auth round trip; sessionStorage and memory do not.
    return {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
      removeItem: (key) => window.localStorage.removeItem(key),
    };
  }

  return {
    getItem: (key) => SecureStore.getItemAsync(sanitizeSecureStoreKey(key)),
    setItem: (key, value) => SecureStore.setItemAsync(sanitizeSecureStoreKey(key), value),
    removeItem: (key) => SecureStore.deleteItemAsync(sanitizeSecureStoreKey(key)),
  };
}

async function clearStoredPendingInvitation() {
  try {
    await clearPendingInvitation(getPendingInvitationStorage());
  } catch {
    // Keep a completed sign-out or invitation action successful if local cleanup is unavailable.
  }
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function fragmentFromUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hash;
  } catch {
    return undefined;
  }
}

function clearBrowserCodeParam() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', cleanCallbackUrl(window.location.href));
}

function scheduleBrowserCallbackUrlCleanup() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    window.setTimeout(clearBrowserCodeParam, 0);
  });
}

function clearCallbackRouteParams() {
  router.setParams({ code: undefined, token_hash: undefined, type: undefined, invitation: undefined, '#': undefined });
  scheduleBrowserCallbackUrlCleanup();
}

function clearCodeFromUrl() {
  clearCallbackRouteParams();
}

function clearInvitationFragment(hasAuthParam: boolean) {
  router.setParams({ invitation: undefined, '#': undefined });
  if (!hasAuthParam) scheduleBrowserCallbackUrlCleanup();
}

async function readInvitationErrorDetails(error: unknown): Promise<{ code?: unknown; message?: unknown }> {
  const candidate = typeof error === 'object' && error !== null
    ? error as { context?: unknown; message?: unknown }
    : undefined;
  const message = typeof candidate?.message === 'string' ? candidate.message : undefined;
  if (candidate?.context instanceof Response) {
    try {
      const payload = await candidate.context.clone().json() as { code?: unknown; error?: unknown; message?: unknown };
      return {
        code: payload.code,
        message: typeof payload.error === 'string' ? payload.error
          : typeof payload.message === 'string' ? payload.message : message,
      };
    } catch {
      return { message };
    }
  }
  return { message };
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
  const params = useLocalSearchParams<{
    code?: string | string[];
    token_hash?: string | string[];
    type?: string | string[];
    invitation?: string | string[];
    '#'?: string | string[];
  }>();
  const codeParam = params.code;
  const tokenHashParam = params.token_hash;
  const typeParam = params.type;
  const invitationParam = params.invitation;
  const code = firstParam(codeParam);
  const tokenHash = firstParam(tokenHashParam);
  const verificationType = firstParam(typeParam);
  const linkingUrl = Linking.useURL();
  const routeFragment = firstParam(params['#']);
  const platformFragment = Platform.OS === 'web'
    ? typeof window === 'undefined' ? undefined : window.location.hash
    : fragmentFromUrl(linkingUrl);
  const incomingInvitationToken = parseInvitationFragment(routeFragment) ?? parseInvitationFragment(platformFragment);
  const hasInvitationFragment = routeFragment !== undefined || Boolean(platformFragment);
  const routeParamsSnapshot = JSON.stringify(params);
  const [invitationToken, setInvitationToken] = useState(incomingInvitationToken);
  const invitationTokenRef = useRef(incomingInvitationToken);
  const tokenCaptureDoneRef = useRef(Boolean(incomingInvitationToken));
  const pendingInvitationSavedRef = useRef(false);
  const hasAuthParam = codeParam !== undefined || tokenHashParam !== undefined || typeParam !== undefined;
  const [exchangeStatus, setExchangeStatus] = useState<CallbackStatus>(() =>
    code || tokenHash ? 'loading' : invitationToken ? 'loading' : callbackStatusAfterCodeClear ?? 'error');
  const [email, setEmail] = useState('');
  const [signInError, setSignInError] = useState('');
  const [sendingSignInLink, setSendingSignInLink] = useState(false);
  const [declineConfirmation, setDeclineConfirmation] = useState(false);
  const status = exchangeStatus;

  useEffect(() => {
    if (incomingInvitationToken && !tokenCaptureDoneRef.current) {
      tokenCaptureDoneRef.current = true;
      invitationTokenRef.current = incomingInvitationToken;
      setInvitationToken(incomingInvitationToken);
      setExchangeStatus('loading');
    }
    if (invitationTokenRef.current && !pendingInvitationSavedRef.current) {
      pendingInvitationSavedRef.current = true;
      void savePendingInvitation(invitationTokenRef.current, getPendingInvitationStorage()).catch(() => {
        pendingInvitationSavedRef.current = false;
      });
    }
    if (hasInvitationFragment || invitationParam !== undefined) {
      // Keep the capability in memory and pending storage. Strip it with router replace semantics.
      clearInvitationFragment(hasAuthParam);
    } else if (tokenCaptureDoneRef.current && !hasAuthParam) {
      // Expo Router can rewrite the URL after setParams; clean it again after each route-state update.
      scheduleBrowserCallbackUrlCleanup();
    }
  }, [hasAuthParam, hasInvitationFragment, incomingInvitationToken, invitationParam, routeParamsSnapshot]);

  useEffect(() => {
    if (hasAuthParam || !invitationToken) return;
    let active = true;
    void (async () => {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getSession();
        if (error) throw new Error();
        if (!data.session) {
          if (active) {
            setExchangeStatus('invite-signin');
            clearCodeFromUrl();
          }
          return;
        }
        if (active) {
          setExchangeStatus('invitation-confirm');
          clearCodeFromUrl();
        }
      } catch {
        if (active) {
          setExchangeStatus('invite-signin');
          clearCodeFromUrl();
        }
      }
    })();
    return () => { active = false; };
  }, [hasAuthParam, invitationToken]);

  useEffect(() => {
    if (!hasAuthParam) return;
    let active = true;
    let authenticated = false;

    void (async () => {
      let activeInvitationToken = invitationTokenRef.current;
      if (!activeInvitationToken) {
        try {
          activeInvitationToken = await loadPendingInvitation(getPendingInvitationStorage());
        } catch {
          activeInvitationToken = undefined;
        }
        if (!active) return;
        if (activeInvitationToken) {
          invitationTokenRef.current = activeInvitationToken;
          setInvitationToken(activeInvitationToken);
        }
      }

      if (!code && (!tokenHash || (verificationType !== 'invite' && verificationType !== 'magiclink'))) {
        // setParams does not remount this screen, so update state as well as the module fallback.
        const malformedStatus: CallbackStatus = activeInvitationToken ? 'invite-signin' : 'error';
        callbackStatusAfterCodeClear = malformedStatus;
        setExchangeStatus(malformedStatus);
        clearCodeFromUrl();
        return;
      }

      try {
        const client = await getSupabaseClient();
        const authResult = code
          ? await client.auth.exchangeCodeForSession(code)
          : await client.auth.verifyOtp({ token_hash: tokenHash!, type: verificationType as 'invite' | 'magiclink' });
        if (authResult.error) throw new Error('Sign-in link could not be completed');
        authenticated = true;
        if (!active) return;

        if (activeInvitationToken) {
          callbackStatusAfterCodeClear = 'invitation-confirm';
          setExchangeStatus('invitation-confirm');
          clearCodeFromUrl();
          return;
        }

        callbackStatusAfterCodeClear = 'complete';
        setExchangeStatus('complete');
        scheduleBookshelfRedirect();
        clearCodeFromUrl();
      } catch {
        if (active) {
          const nextStatus: CallbackStatus = activeInvitationToken
            ? authenticated ? 'accept-error' : 'invite-signin'
            : 'error';
          callbackStatusAfterCodeClear = nextStatus;
          setExchangeStatus(nextStatus);
          clearCodeFromUrl();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [code, hasAuthParam, tokenHash, verificationType]);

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
      await savePendingInvitation(invitationToken, getPendingInvitationStorage());
      const { error } = await client.auth.signInWithOtp({
        email: normalizedEmail,
        options: { emailRedirectTo: callback, shouldCreateUser: true },
      });
      if (error) throw new Error();
      setExchangeStatus('signin-sent');
    } catch {
      clearCodeFromUrl();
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
      await clearStoredPendingInvitation();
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
        const details = await readInvitationErrorDetails(error);
        if (details.code === 'INVITATION_UNAVAILABLE') {
          await clearStoredPendingInvitation();
          setExchangeStatus('expired-invitation');
          clearCodeFromUrl();
          return;
        }
        if (details.code === 'EMAIL_MISMATCH') {
          setExchangeStatus('accept-error');
          clearCodeFromUrl();
          return;
        }
        throw error;
      }
      await clearStoredPendingInvitation();
      callbackStatusAfterCodeClear = 'complete';
      setExchangeStatus('complete');
      scheduleBookshelfRedirect();
      clearCodeFromUrl();
    } catch {
      clearCodeFromUrl();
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
      if (error) throw error;
      await clearStoredPendingInvitation();
      setExchangeStatus('declined-invitation');
      callbackStatusAfterCodeClear = 'declined-invitation';
      clearCodeFromUrl();
    } catch (cause) {
      const details = await readInvitationErrorDetails(cause);
      clearCodeFromUrl();
      if (declineFailureMapsToExpiredInvitation(details.code, details.message)) {
        await clearStoredPendingInvitation();
        setExchangeStatus('expired-invitation');
        setSignInError('');
        return;
      }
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
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: sendingSignInLink, busy: sendingSignInLink }}
              aria-disabled={sendingSignInLink}
              onPress={() => void acceptInvitation()}
              disabled={sendingSignInLink}
              style={styles.button}>
              <ThemedText style={styles.buttonText}>{sendingSignInLink ? 'Accepting…' : 'Accept Invitation'}</ThemedText>
            </Pressable>
            {declineConfirmation ? (
              <View style={styles.declineConfirmation}>
                <ThemedText accessibilityRole="header">Are you sure you want to decline this invitation?</ThemedText>
                <View style={styles.confirmationActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: sendingSignInLink, busy: sendingSignInLink }}
                    aria-disabled={sendingSignInLink}
                    onPress={() => setDeclineConfirmation(false)}
                    disabled={sendingSignInLink}
                    style={[styles.button, styles.secondaryButton, styles.confirmationButton]}>
                    <ThemedText style={[styles.buttonText, styles.secondaryButtonText]}>Back</ThemedText>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: sendingSignInLink, busy: sendingSignInLink }}
                    aria-disabled={sendingSignInLink}
                    onPress={() => void declineInvitation()}
                    disabled={sendingSignInLink}
                    style={[styles.button, styles.secondaryButton, styles.confirmationButton]}>
                    <ThemedText style={[styles.buttonText, styles.secondaryButtonText]}>
                      {sendingSignInLink ? 'Declining…' : 'Confirm decline'}
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: sendingSignInLink, busy: sendingSignInLink }}
                aria-disabled={sendingSignInLink}
                onPress={() => setDeclineConfirmation(true)}
                disabled={sendingSignInLink}
                style={[styles.button, styles.secondaryButton]}>
                <ThemedText style={[styles.buttonText, styles.secondaryButtonText]}>Decline Invitation</ThemedText>
              </Pressable>
            )}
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: sendingSignInLink, busy: sendingSignInLink }}
                  aria-disabled={sendingSignInLink}
                  onPress={() => void sendSignInLink()}
                  disabled={sendingSignInLink}
                  style={styles.button}>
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
  declineConfirmation: {
    gap: SpacingScale.md,
  },
  confirmationActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
  },
  confirmationButton: {
    flex: 1,
    minWidth: 140,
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
