import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { getSupabaseClient } from '@/data/supabase-client';
import { useAuth } from '@/auth/auth-provider';
import { resolveAuthRedirectUrl } from '@/auth/auth-redirect';
import { cleanCallbackUrl, clearPendingInvitation, clearPendingInvitationOnSignOut, declineFailureMapsToExpiredInvitation, getPendingInvitationEpoch, loadPendingInvitation, parseInvitationFragment, savePendingInvitation, shouldClearPendingInvitation, subscribePendingInvitationEpoch } from '@/auth/pending-invitation';
import { clearCapturedWebInvitationToken, getWebInvitationCaptureSnapshot, subscribeToWebInvitationCapture } from '@/auth/web-invitation-capture';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';
import { invitationFlowMode, isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import * as Linking from 'expo-linking';

type CallbackStatus = 'loading' | 'complete' | 'invitation-ready' | 'error' | 'accept-error' | 'expired-invitation' | 'declined-invitation' | 'invitation-confirm' | 'invite-signin' | 'signin-sent' | 'readers-unavailable';

async function clearStoredPendingInvitation() {
  try {
    await clearPendingInvitation(getPendingInvitationStorage());
  } catch {
    // Keep a completed sign-out or invitation action successful if local cleanup is unavailable.
  }
}

async function clearPendingInvitationForResult(result: unknown) {
  if (shouldClearPendingInvitation(result)) await clearStoredPendingInvitation();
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
  router.setParams({ code: undefined, token_hash: undefined, type: undefined, invitation: undefined, ...(Platform.OS !== 'web' ? { '#': undefined } : {}) });
  scheduleBrowserCallbackUrlCleanup();
}

function clearCodeFromUrl() {
  clearCallbackRouteParams();
}

function clearInvitationFragment(hasAuthParam: boolean) {
  router.setParams({ invitation: undefined, ...(Platform.OS !== 'web' ? { '#': undefined } : {}) });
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
// Preserve a plain sign-in result if clearing callback params remounts this screen.
let nonInvitationStatusAfterCodeClear: 'complete' | 'error' | undefined;

function scheduleBookshelfRedirect() {
  if (bookshelfRedirectTimer) clearTimeout(bookshelfRedirectTimer);
  bookshelfRedirectTimer = setTimeout(() => {
    bookshelfRedirectTimer = undefined;
    nonInvitationStatusAfterCodeClear = undefined;
    clearBrowserCodeParam();
    router.replace('/');
  }, 300);
}

export default function AuthCallbackScreen() {
  const { refresh } = useAuth();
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
  const webInvitationCapture = useSyncExternalStore(
    subscribeToWebInvitationCapture,
    getWebInvitationCaptureSnapshot,
    getWebInvitationCaptureSnapshot,
  );
  const platformFragment = Platform.OS === 'web' ? undefined : fragmentFromUrl(linkingUrl);
  const routeFragment = Platform.OS !== 'web' ? firstParam(params['#']) : undefined;
  const incomingInvitationToken = Platform.OS === 'web'
    ? webInvitationCapture.token
    : parseInvitationFragment(platformFragment) ?? parseInvitationFragment(routeFragment);
  const hasInvitationFragment = Platform.OS === 'web'
    ? webInvitationCapture.sequence > 0
    : Boolean(platformFragment || routeFragment);
  const routeParamsSnapshot = JSON.stringify(params);
  const readersEnabled = isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const hasAuthParam = codeParam !== undefined || tokenHashParam !== undefined || typeParam !== undefined;
  const priorNonInvitationStatus = !hasAuthParam && !incomingInvitationToken
    ? nonInvitationStatusAfterCodeClear
    : undefined;
  const [invitationToken, setInvitationToken] = useState(incomingInvitationToken);
  const invitationTokenRef = useRef(incomingInvitationToken);
  const invitationEpochRef = useRef(getPendingInvitationEpoch());
  const switchingAccountRef = useRef(false);
  const tokenCaptureDoneRef = useRef(Boolean(incomingInvitationToken));
  const pendingInvitationSavedRef = useRef(false);
  const authCallbackHandledRef = useRef(false);
  const [exchangeStatus, setExchangeStatus] = useState<CallbackStatus>(() =>
    invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(incomingInvitationToken)) === 'unavailable'
      ? 'readers-unavailable'
      : hasAuthParam ? 'loading' : priorNonInvitationStatus ?? 'loading');
  const [email, setEmail] = useState('');
  const [signInError, setSignInError] = useState('');
  const [sendingSignInLink, setSendingSignInLink] = useState(false);
  const [declineConfirmation, setDeclineConfirmation] = useState(false);
  const [acceptedBookshelfId, setAcceptedBookshelfId] = useState<string>();
  const [acceptedChildName, setAcceptedChildName] = useState<string>();
  const readyNavigationRef = useRef(false);
  const status = exchangeStatus;
  const previousWebCaptureSequenceRef = useRef(webInvitationCapture.sequence);
  const latestWebCaptureSequenceRef = useRef(webInvitationCapture.sequence);

  useEffect(() => subscribePendingInvitationEpoch(() => {
    if (switchingAccountRef.current) return;
    invitationTokenRef.current = undefined;
    clearCapturedWebInvitationToken(latestWebCaptureSequenceRef.current);
    setInvitationToken(undefined);
    setAcceptedBookshelfId(undefined);
    setAcceptedChildName(undefined);
    setExchangeStatus('error');
  }), []);

  useEffect(() => {
    latestWebCaptureSequenceRef.current = webInvitationCapture.sequence;
  }, [webInvitationCapture.sequence]);

  useEffect(() => () => {
    clearCapturedWebInvitationToken(latestWebCaptureSequenceRef.current);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || webInvitationCapture.sequence === previousWebCaptureSequenceRef.current) return;
    previousWebCaptureSequenceRef.current = webInvitationCapture.sequence;
    invitationEpochRef.current = getPendingInvitationEpoch();
    tokenCaptureDoneRef.current = false;
    pendingInvitationSavedRef.current = false;
    authCallbackHandledRef.current = false;
    nonInvitationStatusAfterCodeClear = undefined;
    if (bookshelfRedirectTimer) clearTimeout(bookshelfRedirectTimer);
    bookshelfRedirectTimer = undefined;
    setSignInError('');
    setDeclineConfirmation(false);
  }, [webInvitationCapture.sequence]);

  useEffect(() => {
    if (incomingInvitationToken) nonInvitationStatusAfterCodeClear = undefined;
    if (incomingInvitationToken && !tokenCaptureDoneRef.current) {
      tokenCaptureDoneRef.current = true;
      invitationTokenRef.current = incomingInvitationToken;
      setInvitationToken(incomingInvitationToken);
      setExchangeStatus('loading');
    }
    if (incomingInvitationToken && !pendingInvitationSavedRef.current) {
      pendingInvitationSavedRef.current = true;
      const storage = getPendingInvitationStorage();
      const saveOrClear = readersEnabled
        ? savePendingInvitation(incomingInvitationToken, storage, Date.now(), invitationEpochRef.current)
        : clearPendingInvitation(storage);
      void saveOrClear.catch(() => {
        pendingInvitationSavedRef.current = false;
      });
    }
    if (invitationParam !== undefined || (Platform.OS !== 'web' && hasInvitationFragment)) {
      clearInvitationFragment(hasAuthParam);
    } else if (tokenCaptureDoneRef.current && !hasAuthParam) {
      scheduleBrowserCallbackUrlCleanup();
    }
  }, [hasAuthParam, hasInvitationFragment, incomingInvitationToken, invitationParam, readersEnabled, routeParamsSnapshot, webInvitationCapture.sequence]);

  useEffect(() => {
    if (hasAuthParam || authCallbackHandledRef.current) return;
    let active = true;
    void (async () => {
      const epoch = getPendingInvitationEpoch();
      let activeInvitationToken = invitationTokenRef.current;
      if (!activeInvitationToken) {
        try {
          activeInvitationToken = await loadPendingInvitation(getPendingInvitationStorage());
        } catch {
          activeInvitationToken = undefined;
        }
        if (!active || epoch !== getPendingInvitationEpoch()) return;
        if (activeInvitationToken) {
          nonInvitationStatusAfterCodeClear = undefined;
          invitationTokenRef.current = activeInvitationToken;
          setInvitationToken(activeInvitationToken);
          setExchangeStatus('loading');
        }
      }
      if (!activeInvitationToken) {
        if (active && !priorNonInvitationStatus) setExchangeStatus('error');
        return;
      }
      if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, true) === 'unavailable') {
        await clearStoredPendingInvitation();
        if (active && epoch === getPendingInvitationEpoch()) setExchangeStatus('readers-unavailable');
        return;
      }
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getSession();
        if (error) throw new Error();
        if (!active || epoch !== getPendingInvitationEpoch()) return;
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
        if (active && epoch === getPendingInvitationEpoch()) {
          setExchangeStatus('invite-signin');
          clearCodeFromUrl();
        }
      }
    })();
    return () => { active = false; };
  }, [hasAuthParam, incomingInvitationToken, priorNonInvitationStatus, webInvitationCapture.sequence]);

  useEffect(() => {
    if (!hasAuthParam) return;
    authCallbackHandledRef.current = true;
    let active = true;
    let authenticated = false;

    void (async () => {
      const epoch = getPendingInvitationEpoch();
      let activeInvitationToken = invitationTokenRef.current;
      if (!activeInvitationToken) {
        try {
          activeInvitationToken = await loadPendingInvitation(getPendingInvitationStorage());
        } catch {
          activeInvitationToken = undefined;
        }
        if (!active || epoch !== getPendingInvitationEpoch()) return;
        if (activeInvitationToken) {
          nonInvitationStatusAfterCodeClear = undefined;
          invitationTokenRef.current = activeInvitationToken;
          setInvitationToken(activeInvitationToken);
        }
      }

      if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(activeInvitationToken)) === 'unavailable') {
        await clearStoredPendingInvitation();
        if (active && epoch === getPendingInvitationEpoch()) {
          setExchangeStatus('readers-unavailable');
          clearCodeFromUrl();
        }
        return;
      }

      if (!code && (!tokenHash || (verificationType !== 'invite' && verificationType !== 'magiclink'))) {
        const malformedStatus: CallbackStatus = activeInvitationToken ? 'invite-signin' : 'error';
        if (!activeInvitationToken) nonInvitationStatusAfterCodeClear = 'error';
        setExchangeStatus(malformedStatus);
        clearCodeFromUrl();
        return;
      }

      try {
        const client = await getSupabaseClient();
        if (!active || epoch !== getPendingInvitationEpoch()) return;
        const authResult = code
          ? await client.auth.exchangeCodeForSession(code)
          : await client.auth.verifyOtp({ token_hash: tokenHash!, type: verificationType as 'invite' | 'magiclink' });
        if (authResult.error) throw new Error('Sign-in link could not be completed');
        authenticated = true;
        if (!active || epoch !== getPendingInvitationEpoch()) return;

        if (activeInvitationToken) {
          setExchangeStatus('invitation-confirm');
          clearCodeFromUrl();
          return;
        }

        nonInvitationStatusAfterCodeClear = 'complete';
        setExchangeStatus('complete');
        scheduleBookshelfRedirect();
        clearCodeFromUrl();
      } catch {
        if (active && epoch === getPendingInvitationEpoch()) {
          const nextStatus: CallbackStatus = activeInvitationToken
            ? authenticated ? 'accept-error' : 'invite-signin'
            : 'error';
          if (!activeInvitationToken) nonInvitationStatusAfterCodeClear = 'error';
          setExchangeStatus(nextStatus);
          clearCodeFromUrl();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [code, hasAuthParam, tokenHash, verificationType, webInvitationCapture.sequence]);

  async function sendSignInLink() {
    const epoch = getPendingInvitationEpoch();
    if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(invitationToken)) !== 'enabled') return;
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
      await savePendingInvitation(invitationToken, getPendingInvitationStorage(), Date.now(), epoch);
      if (epoch !== getPendingInvitationEpoch()) return;
      const { error } = await client.auth.signInWithOtp({
        email: normalizedEmail,
        options: { emailRedirectTo: callback, shouldCreateUser: true },
      });
      if (error) throw new Error();
      if (epoch !== getPendingInvitationEpoch()) return;
      setExchangeStatus('signin-sent');
    } catch {
      if (epoch !== getPendingInvitationEpoch()) return;
      clearCodeFromUrl();
      setSignInError('We couldn’t send a sign-in link. Check the email address and try again.');
      setExchangeStatus('invite-signin');
    } finally {
      setSendingSignInLink(false);
    }
  }

  async function switchAccount() {
    if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(invitationToken)) !== 'enabled') return;
    switchingAccountRef.current = true;
    try {
      const client = await getSupabaseClient();
      await clearPendingInvitationOnSignOut(getPendingInvitationStorage());
      const { error } = await client.auth.signOut();
      if (error) throw error;
      invitationEpochRef.current = getPendingInvitationEpoch();
      setExchangeStatus('invite-signin');
    } catch {
      setSignInError('Sign out before continuing with the invited email address.');
    } finally {
      switchingAccountRef.current = false;
    }
  }

  async function acceptInvitation() {
    const epoch = getPendingInvitationEpoch();
    if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(invitationToken)) !== 'enabled' || !invitationToken || sendingSignInLink) return;
    setSendingSignInLink(true);
    setSignInError('');
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.functions.invoke('reader-invitations', {
        body: { action: 'accept', token: invitationToken },
      });
      if (epoch !== getPendingInvitationEpoch()) return;
      if (error) {
        const details = await readInvitationErrorDetails(error);
        if (epoch !== getPendingInvitationEpoch()) return;
        await clearPendingInvitationForResult(details.code);
        if (epoch !== getPendingInvitationEpoch()) return;
        if (details.code === 'INVITATION_UNAVAILABLE') {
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
      await clearPendingInvitationForResult('accepted');
      if (epoch !== getPendingInvitationEpoch()) return;
      setAcceptedBookshelfId(typeof data?.bookshelfId === 'string' && data.bookshelfId.trim() ? data.bookshelfId : undefined);
      const childName = typeof data?.childName === 'string' ? data.childName.trim() : '';
      setAcceptedChildName(childName && childName.length <= 60 ? childName : undefined);
      setExchangeStatus('invitation-ready');
      clearCodeFromUrl();
    } catch {
      if (epoch !== getPendingInvitationEpoch()) return;
      clearCodeFromUrl();
      setSignInError('We couldn’t confirm acceptance. No Bookshelf access was changed. Try again.');
    } finally {
      setSendingSignInLink(false);
    }
  }

  async function openReadyDestination(destination: 'record' | 'library') {
    const epoch = getPendingInvitationEpoch();
    if (readyNavigationRef.current) return;
    readyNavigationRef.current = true;
    try { await refresh(); } catch { /* Navigation remains available if access refresh fails. */ }
    if (epoch !== getPendingInvitationEpoch()) return;
    if (destination === 'record') {
      if (acceptedBookshelfId) router.replace({ pathname: '/record', params: { bookshelfId: acceptedBookshelfId } });
      else router.replace('/record');
    } else if (acceptedBookshelfId) {
      router.replace({ pathname: '/bookshelf/[id]', params: { id: acceptedBookshelfId } });
    } else router.replace('/');
  }

  async function declineInvitation() {
    const epoch = getPendingInvitationEpoch();
    if (invitationFlowMode(process.env.EXPO_PUBLIC_READERS, Boolean(invitationToken)) !== 'enabled' || !invitationToken || sendingSignInLink) return;
    setSendingSignInLink(true);
    setSignInError('');
    try {
      const client = await getSupabaseClient();
      const { error } = await client.functions.invoke('reader-invitations', {
        body: { action: 'decline', token: invitationToken },
      });
      if (epoch !== getPendingInvitationEpoch()) return;
      if (error) throw error;
      await clearPendingInvitationForResult('declined');
      if (epoch !== getPendingInvitationEpoch()) return;
      setExchangeStatus('declined-invitation');
      clearCodeFromUrl();
    } catch (cause) {
      const details = await readInvitationErrorDetails(cause);
      if (epoch !== getPendingInvitationEpoch()) return;
      clearCodeFromUrl();
      const unavailable = declineFailureMapsToExpiredInvitation(details.code, details.message);
      await clearPendingInvitationForResult(unavailable ? 'INVITATION_UNAVAILABLE' : details.code);
      if (epoch !== getPendingInvitationEpoch()) return;
      if (unavailable) {
        setExchangeStatus('expired-invitation');
        setSignInError('');
        return;
      }
      setSignInError('We couldn’t decline this invitation. No Bookshelf access was changed. Try again.');
    } finally {
      setSendingSignInLink(false);
    }
  }

  if (status === 'readers-unavailable') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText accessibilityLiveRegion="polite" style={styles.status}>Readers aren’t available yet.</ThemedText>
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
            <ThemedText style={styles.buttonText}>Go to Your Library</ThemedText>
          </Pressable>
        </ThemedView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ThemedView type="backgroundElement" style={styles.card}>
        {status === 'invitation-confirm' ? (
          <ThemedText testID="callback-invited-title" type="title" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>{"You’ve been invited to be a Reader! ❤️"}</ThemedText>
        ) : status === 'invitation-ready' ? (
          <ThemedText testID="callback-ready-title" type="title" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
            {acceptedChildName ? `You’re ready to read to ${acceptedChildName}! ❤️` : "You’re ready to read! ❤️"}
          </ThemedText>
        ) : <ThemedText type="title" accessibilityRole="header" style={styles.title}>Finishing sign-in</ThemedText>}
        {status === 'loading' ? (
          <ActivityIndicator color={Palette.sageButton} />
        ) : null}
        {status !== 'invitation-ready' ? <ThemedText accessibilityLiveRegion="polite" style={styles.status}>
          {status === 'loading'
            ? 'Checking your sign-in link…'
            : status === 'complete'
              ? 'You’re signed in. Opening your Bookshelf…'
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
        </ThemedText> : null}
        {status === 'invitation-ready' ? (
          <View style={styles.signInForm}>
            <Pressable testID="callback-record-story" accessibilityRole="button" onPress={() => void openReadyDestination('record')} style={styles.button}>
              <ThemedText style={styles.buttonText}>Record a Story</ThemedText>
            </Pressable>
            <Pressable testID={acceptedBookshelfId ? 'callback-open-bookshelf' : 'callback-ready-library'} accessibilityRole="button" onPress={() => void openReadyDestination('library')} style={styles.button}>
              <ThemedText style={styles.buttonText}>{acceptedBookshelfId ? 'Open Bookshelf' : 'Go to Your Library'}</ThemedText>
            </Pressable>
          </View>
        ) : null}
        {status === 'invitation-confirm' ? (
          <View style={styles.signInForm}>
            {signInError ? <ThemedText accessibilityLiveRegion="polite">{signInError}</ThemedText> : null}
            <Pressable
              testID="callback-accept"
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
              nonInvitationStatusAfterCodeClear = undefined;
              router.replace('/');
            }}
            style={styles.button}>
            <ThemedText style={styles.buttonText}>Go to Your Library</ThemedText>
          </Pressable>
        ) : null}
        {status === 'expired-invitation' ? (
          <Pressable testID="callback-back-to-library" accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
            <ThemedText style={styles.buttonText}>Go to Your Library</ThemedText>
          </Pressable>
        ) : null}
        {status === 'declined-invitation' ? (
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.button}>
            <ThemedText style={styles.buttonText}>Go to Your Library</ThemedText>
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
