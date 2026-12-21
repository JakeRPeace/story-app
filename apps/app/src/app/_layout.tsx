import { CormorantGaramond_500Medium } from '@expo-google-fonts/cormorant-garamond/500Medium';
import { CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond/500Medium_Italic';
import { CormorantGaramond_600SemiBold } from '@expo-google-fonts/cormorant-garamond/600SemiBold';
import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { Lora_500Medium } from '@expo-google-fonts/lora/500Medium';
import { Lora_500Medium_Italic } from '@expo-google-fonts/lora/500Medium_Italic';
import { Lora_600SemiBold } from '@expo-google-fonts/lora/600SemiBold';
import { Lora_700Bold } from '@expo-google-fonts/lora/700Bold';
import { useFonts } from 'expo-font';
import { DefaultTheme, type ErrorBoundaryProps, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { VisibleFailures } from '@/components/ui/visible-failures';
import { HeaderBackButton } from '@/components/navigation/header-back-button';
import { primeReducedMotion } from '@/components/ui/motion';
import { playerBackLabel, resolvePlayerBack, type PlayerBackAction, type PreviousRoute } from '@/components/player/player-back';
import { releasePlayerBackPrevention } from '@/components/player/player-back-prevention';
import { OtaUpdateIndicator } from '@/components/updates/ota-update-indicator';
import { cleanupPendingInvitationAtAppStart } from '@/auth/pending-invitation';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';
import { useAuth, AuthProvider } from '@/auth/auth-provider';
import { isAuthCallbackPath } from '@/auth/auth-redirect';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import { APP_NAME } from '@/constants/brand';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { hydrateLocalStories, useLocalStories } from '@/data';
import { installGlobalClientFailureReporting, reportClientFailure } from '@/data/client-failure-reporting';
import { getWebInvitationCaptureSnapshot, subscribeToWebInvitationCapture } from '@/auth/web-invitation-capture';

const FONT_LOAD_TIMEOUT_MS = 2500;

// Start the Reduce Motion read while the native splash is up, so the first
// StoryReveal paints at rest when motion is reduced.
primeReducedMotion();
void Promise.resolve(SplashScreen.preventAutoHideAsync()).catch(() => {});

export const unstable_settings = {
  anchor: 'index',
};

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void Promise.resolve(SplashScreen.hideAsync()).catch(() => {});
  }, []);

  useEffect(() => {
    reportClientFailure({ source: 'error_boundary', error });
  }, [error]);

  return (
    <View style={errorStyles.screen}>
      <View style={errorStyles.card}>
        <Text style={errorStyles.title} accessibilityRole="header">
          Something went wrong
        </Text>
        <Text style={errorStyles.body}>
          {APP_NAME} ran into a snag opening this screen. Try again to continue.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Try Again"
          testID="root-error-retry"
          onPress={retry}
          style={errorStyles.button}>
          <Text style={errorStyles.buttonLabel}>Try Again</Text>
        </Pressable>
      </View>
      <VisibleFailures />
    </View>
  );
}

function PlayerHeaderBack({ storyIdParam, bookshelfIdParam, getPreviousRoute, navigation }: {
  storyIdParam: unknown;
  bookshelfIdParam: unknown;
  getPreviousRoute: () => PreviousRoute;
  navigation: {
    isFocused(): boolean;
  };
}) {
  const { repository } = useLocalStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const storyId = Array.isArray(storyIdParam) ? storyIdParam.find((item) => typeof item === 'string') : storyIdParam;
  const resolveBackAction = useCallback(() => resolvePlayerBack(getPreviousRoute(), bookshelfIdParam, () => {
    if (!viewer || typeof storyId !== 'string') return undefined;
    return repository.listBookshelves(viewer).find((item) => repository.getStory(storyId, viewer, item.id))?.id;
  }), [bookshelfIdParam, getPreviousRoute, repository, storyId, viewer]);
  const performBackAction = useCallback((action: PlayerBackAction) => {
    if (action.kind === 'back') router.back();
    else if (action.kind === 'replace') router.replace({ pathname: '/bookshelf/[id]', params: { id: action.bookshelfId } });
    else router.replace('/');
  }, []);
  const onPress = useCallback(() => {
    const action = resolveBackAction();
    // SDK 58: screen-level usePreventRemove blocks replaces until released.
    if (action.kind !== 'back') releasePlayerBackPrevention();
    performBackAction(action);
  }, [performBackAction, resolveBackAction]);

  useEffect(() => {
    const hardwareBack = Platform.OS === 'android'
      ? BackHandler.addEventListener('hardwareBackPress', () => {
        if (!navigation.isFocused()) return false;
        onPress();
        return true;
      })
      : undefined;
    return () => {
      hardwareBack?.remove();
    };
  }, [navigation, onPress]);

  return <HeaderBackButton label={playerBackLabel(resolveBackAction())} onPress={onPress} tone="dark" />;
}

export default function RootLayout() {
  const pathname = usePathname();
  const isAuthCallbackRoute = isAuthCallbackPath(pathname) ||
    (Platform.OS === 'web' && typeof window !== 'undefined' && isAuthCallbackPath(window.location.pathname));
  const webInvitationCapture = useSyncExternalStore(
    subscribeToWebInvitationCapture,
    getWebInvitationCaptureSnapshot,
    getWebInvitationCaptureSnapshot,
  );

  useEffect(() => {
    installGlobalClientFailureReporting();
    void hydrateLocalStories();
  }, []);

  useEffect(() => {
    try {
      void cleanupPendingInvitationAtAppStart(
        getPendingInvitationStorage(),
        isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS),
        Date.now(),
        isAuthCallbackRoute,
      ).catch((error) => reportClientFailure({ source: 'library.local', phase: 'startupInvitationStorage', error }));
    } catch (error) {
      reportClientFailure({ source: 'library.local', phase: 'startupInvitationStorage', error });
    }
  }, [isAuthCallbackRoute]);

  useEffect(() => {
    if (Platform.OS !== 'web' || webInvitationCapture.sequence === 0 || typeof window === 'undefined') return;
    if (!isAuthCallbackPath(new URL(window.location.href).pathname)) router.replace('/auth/callback');
  }, [webInvitationCapture.sequence]);

  const [loaded, error] = useFonts({
    Lora_400Regular,
    Lora_500Medium,
    Lora_500Medium_Italic,
    Lora_600SemiBold,
    Lora_700Bold,
    CormorantGaramond_500Medium,
    CormorantGaramond_600SemiBold,
    CormorantGaramond_500Medium_Italic,
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);

  useEffect(() => {
    if (loaded || error || fontTimedOut) return;
    const timer = setTimeout(() => setFontTimedOut(true), FONT_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loaded, error, fontTimedOut]);

  const fontsReady = loaded || Boolean(error) || fontTimedOut;

  useEffect(() => {
    if (fontsReady) {
      void Promise.resolve(SplashScreen.hideAsync()).catch(() => {});
    }
  }, [fontsReady]);

  return (
    <ThemeProvider value={DefaultTheme}>
      <AuthProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: Palette.parchment },
            headerShadowVisible: false,
            headerTintColor: Palette.moss,
            headerTitleStyle: {
              color: Palette.leaf,
              fontFamily: FontFamily.displaySemiBold,
              fontSize: 19,
            },
            contentStyle: { backgroundColor: Palette.parchment },
          }}>
          <Stack.Screen name="index" options={{ title: 'Your Library', headerShown: false, animationTypeForReplace: 'pop' }} />
          <Stack.Screen name="library" options={{ title: 'Your Library', headerShown: false, animationTypeForReplace: 'pop' }} />
          <Stack.Screen
            name="child/new"
            options={{
              title: 'Add a Child',
              headerBackTitle: 'Your Library',
              ...(Platform.OS !== 'web' ? { presentation: 'formSheet' as const, sheetGrabberVisible: true } : null),
            }}
          />
          <Stack.Screen
            name="settings/index"
            options={{
              title: 'Account & Settings',
              headerBackTitle: 'Your Library',
              ...(Platform.OS !== 'web' ? { presentation: 'formSheet' as const, sheetGrabberVisible: true } : null),
              headerLeft: ({ canGoBack }) => canGoBack
                ? <HeaderBackButton label="Your Library" onPress={() => router.back()} />
                : null,
            }}
          />
          <Stack.Screen
            name="settings/child/[id]"
            options={{
              title: 'Child Settings',
              headerBackTitle: 'Back',
              headerLeft: ({ canGoBack }) => canGoBack
                ? <HeaderBackButton label="Back" onPress={() => router.back()} />
                : null,
            }}
          />
          <Stack.Screen
            name="bookshelf/[id]"
            options={{
              title: 'Bookshelf',
              headerBackTitle: 'Your Library',
              headerShown: true,
              animationTypeForReplace: 'pop',
              headerLeft: ({ canGoBack }) => canGoBack
                ? <HeaderBackButton label="Your Library" onPress={() => router.back()} />
                : null,
            }}
          />
          <Stack.Screen
            name="bookshelf/[id]/readers"
            options={{ animationTypeForReplace: 'pop' }}
          />
          <Stack.Screen name="auth/callback" options={{ title: 'Sign in', headerShown: false }} />
          <Stack.Screen
            name="record"
            options={({ route }) => {
              // Record opened from Your Library has no bookshelfId; label the way back accordingly.
              const fromBookshelf = !!(route.params as { bookshelfId?: string } | undefined)?.bookshelfId;
              const backLabel = fromBookshelf ? 'Bookshelf' : 'Your Library';
              return {
                title: 'Record a Story',
                headerBackTitle: backLabel,
                headerShown: true,
                animation: 'fade_from_bottom',
                headerLeft: ({ canGoBack }: { canGoBack?: boolean }) => canGoBack
                  ? <HeaderBackButton label={backLabel} onPress={() => router.back()} />
                  : null,
              };
            }}
          />
          <Stack.Screen
            name="story/[id]"
            options={({ route, navigation }) => ({
              title: 'Story',
              headerBackTitle: 'Bookshelf',
              headerShown: true,
              animation: 'fade',
              headerStyle: { backgroundColor: Palette.playerChrome },
              headerTintColor: Palette.playerInk,
              headerTitleStyle: {
                color: Palette.playerInk,
                fontFamily: FontFamily.displaySemiBold,
                fontSize: 19,
              },
              contentStyle: { backgroundColor: Palette.playerChrome },
              // Always shown: the anchor Library sits under cold deep links, so the
              // button decides itself whether "back" is the origin Bookshelf.
              headerLeft: () => (
                <PlayerHeaderBack
                  storyIdParam={(route.params as { id?: unknown } | undefined)?.id}
                  bookshelfIdParam={(route.params as { bookshelfId?: unknown } | undefined)?.bookshelfId}
                  navigation={navigation}
                  getPreviousRoute={() => {
                    const state = navigation.getState();
                    const index = state.routes.findIndex((item: { key: string }) => item.key === route.key);
                    return index > 0 ? state.routes[index - 1] : undefined;
                  }}
                />
              ),
            })}
          />
        </Stack>
        <OtaUpdateIndicator />
        <VisibleFailures />
      </AuthProvider>
    </ThemeProvider>
  );
}

const errorStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.parchment,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SpacingScale.xl,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Palette.card,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: SpacingScale.xl,
    gap: SpacingScale.md,
    alignItems: 'center',
  },
  title: {
    color: Palette.leaf,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    textAlign: 'center',
  },
  body: {
    color: Palette.ink,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  button: {
    marginTop: SpacingScale.xs,
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.xl,
    paddingVertical: SpacingScale.md,
    borderRadius: Radii.pill,
    backgroundColor: Palette.moss,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    color: Palette.card,
    fontSize: 16,
    fontWeight: '600',
  },
});

