import {
  CormorantGaramond_500Medium,
  CormorantGaramond_500Medium_Italic,
  CormorantGaramond_600SemiBold,
} from '@expo-google-fonts/cormorant-garamond';
import {
  Lora_400Regular,
  Lora_500Medium,
  Lora_500Medium_Italic,
  Lora_600SemiBold,
  Lora_700Bold,
} from '@expo-google-fonts/lora';
import { useFonts } from 'expo-font';
import { DefaultTheme, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { playerBackLabel, resolvePlayerBack, type PlayerBackAction, type PreviousRoute } from '@/components/player/player-back';
import { cleanupPendingInvitationAtAppStart } from '@/auth/pending-invitation';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';
import { useAuth, AuthProvider } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import { FontFamily, Palette } from '@/constants/theme';
import { hydrateLocalStories, useLocalStories } from '@/data';
import { getWebInvitationCaptureSnapshot, subscribeToWebInvitationCapture } from '@/auth/web-invitation-capture';

SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: 'index',
};

function HeaderBackButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Back to ${label}`}
      testID="header-back-button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.headerBackTarget, pressed && styles.headerBackPressed]}>
      <Text style={styles.headerBackLabel}>{`‹ ${label}`}</Text>
    </Pressable>
  );
}

function PlayerHeaderBack({ storyIdParam, bookshelfIdParam, getPreviousRoute, navigation }: {
  storyIdParam: unknown;
  bookshelfIdParam: unknown;
  getPreviousRoute: () => PreviousRoute;
  navigation: {
    isFocused(): boolean;
    addListener(event: 'beforeRemove', listener: (event: {
      data: { action: { type: string } };
      preventDefault(): void;
    }) => void): () => void;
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
  const onPress = useCallback(() => performBackAction(resolveBackAction()), [performBackAction, resolveBackAction]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (!['GO_BACK', 'POP', 'POP_TO_TOP'].includes(event.data.action.type)) return;
      const action = resolveBackAction();
      if (action.kind === 'back') return;
      event.preventDefault();
      performBackAction(action);
    });
    const hardwareBack = Platform.OS === 'android'
      ? BackHandler.addEventListener('hardwareBackPress', () => {
        if (!navigation.isFocused()) return false;
        onPress();
        return true;
      })
      : undefined;
    return () => {
      unsubscribe();
      hardwareBack?.remove();
    };
  }, [navigation, onPress, performBackAction, resolveBackAction]);

  return <HeaderBackButton label={playerBackLabel(resolveBackAction())} onPress={onPress} />;
}

export default function RootLayout() {
  const pathname = usePathname();
  const isAuthCallbackRoute = pathname.replace(/\/+$/, '') === '/auth/callback' ||
    (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/auth/callback');
  const webInvitationCapture = useSyncExternalStore(
    subscribeToWebInvitationCapture,
    getWebInvitationCaptureSnapshot,
    getWebInvitationCaptureSnapshot,
  );

  useEffect(() => {
    void hydrateLocalStories();
  }, []);

  useEffect(() => {
    try {
      void cleanupPendingInvitationAtAppStart(
        getPendingInvitationStorage(),
        isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS),
        Date.now(),
        isAuthCallbackRoute,
      ).catch(() => undefined);
    } catch {
      // Storage can be unavailable during app startup.
    }
  }, [isAuthCallbackRoute]);

  useEffect(() => {
    if (Platform.OS !== 'web' || webInvitationCapture.sequence === 0 || typeof window === 'undefined') return;
    const pathname = new URL(window.location.href).pathname.replace(/\/+$/, '') || '/';
    if (pathname !== '/auth/callback') router.replace('/auth/callback');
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

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <ThemeProvider value={DefaultTheme}>
      <AnimatedSplashOverlay />
      <AuthProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: Palette.paper },
            headerTintColor: Palette.sageButton,
            headerTitleStyle: { color: Palette.leaf, fontFamily: FontFamily.displaySemiBold },
          }}>
          <Stack.Screen name="index" options={{ title: 'Your Library', headerShown: false }} />
          <Stack.Screen name="library" options={{ title: 'Your Library', headerShown: false }} />
          <Stack.Screen name="child/new" options={{ title: 'Add a Child', headerBackTitle: 'Your Library' }} />
          <Stack.Screen
            name="bookshelf/[id]"
            options={{
              title: 'Bookshelf',
              headerBackTitle: 'Your Library',
              headerShown: true,
              headerLeft: ({ canGoBack }) => canGoBack
                ? <HeaderBackButton label="Your Library" onPress={() => router.back()} />
                : null,
            }}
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
      </AuthProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  headerBackTarget: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  headerBackLabel: {
    color: Palette.sageButton,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 14,
  },
  headerBackPressed: { opacity: 0.7 },
});
