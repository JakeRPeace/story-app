import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { getSupabaseClient } from '@/data/supabase-client';

type CallbackStatus = 'loading' | 'complete' | 'error';

function clearBrowserCodeParam() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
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
  const { code: codeParam } = useLocalSearchParams<{ code?: string | string[] }>();
  const code = Array.isArray(codeParam) ? codeParam[0] : codeParam;
  const hasCodeParam = codeParam !== undefined;
  const [exchangeStatus, setExchangeStatus] = useState<CallbackStatus>(() =>
    code ? 'loading' : callbackStatusAfterCodeClear ?? 'error');
  const status = exchangeStatus;

  useEffect(() => {
    if (!hasCodeParam) return;

    const clearCodeFromUrl = () => {
      router.replace('/auth/callback');
      clearBrowserCodeParam();
    };

    if (!code) {
      callbackStatusAfterCodeClear = 'error';
      clearCodeFromUrl();
      return;
    }

    let active = true;

    void (async () => {
      try {
        const client = await getSupabaseClient();
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error) throw new Error('Sign-in link could not be completed');
        if (!active) return;

        callbackStatusAfterCodeClear = 'complete';
        setExchangeStatus('complete');
        scheduleBookshelfRedirect();
        clearCodeFromUrl();
      } catch {
        if (active) {
          callbackStatusAfterCodeClear = 'error';
          setExchangeStatus('error');
          clearCodeFromUrl();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [code, hasCodeParam]);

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
              ? 'You’re signed in. Opening your Bookshelf…'
              : 'We couldn’t complete this sign-in link. Request a new link and try again.'}
        </ThemedText>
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
  buttonText: {
    color: Palette.white,
    fontFamily: FontFamily.bodySemiBold,
    textAlign: 'center',
  },
});
