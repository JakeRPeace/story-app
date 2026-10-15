import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { getSupabaseClient } from '@/data/supabase-client';

type CallbackStatus = 'loading' | 'complete' | 'error';

export default function AuthCallbackScreen() {
  const { code: codeParam } = useLocalSearchParams<{ code?: string | string[] }>();
  const code = Array.isArray(codeParam) ? codeParam[0] : codeParam;
  const [exchangeStatus, setExchangeStatus] = useState<CallbackStatus>('loading');
  const status = code ? exchangeStatus : 'error';

  useEffect(() => {
    if (!code) return;

    let active = true;
    let replaceTimer: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      try {
        const client = await getSupabaseClient();
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error) throw new Error('Sign-in link could not be completed');
        if (!active) return;

        setExchangeStatus('complete');
        replaceTimer = setTimeout(() => router.replace('/'), 300);
      } catch {
        if (active) setExchangeStatus('error');
      }
    })();

    return () => {
      active = false;
      if (replaceTimer) clearTimeout(replaceTimer);
    };
  }, [code]);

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
            onPress={() => router.replace('/')}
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
