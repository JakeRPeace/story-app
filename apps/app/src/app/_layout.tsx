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
import { DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { resolvePlayerBack, type PreviousRoute } from '@/components/player/player-back';
import { useAuth , AuthProvider } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { FontFamily, Palette } from '@/constants/theme';
import { hydrateLocalStories, useLocalStories } from '@/data';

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

function PlayerHeaderBack({ storyIdParam, bookshelfIdParam, getPreviousRoute }: {
  storyIdParam: unknown;
  bookshelfIdParam: unknown;
  getPreviousRoute: () => PreviousRoute;
}) {
  const { repository } = useLocalStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const onPress = () => {
    const storyId = Array.isArray(storyIdParam) ? storyIdParam[0] : storyIdParam;
    const action = resolvePlayerBack(getPreviousRoute(), bookshelfIdParam, () => {
      if (!viewer || typeof storyId !== 'string') return undefined;
      return repository.listBookshelves(viewer).find((item) => repository.getStory(storyId, viewer, item.id))?.id;
    });
    if (action.kind === 'back') router.back();
    else if (action.kind === 'replace') router.replace({ pathname: '/bookshelf/[id]', params: { id: action.bookshelfId } });
    else router.replace('/');
  };
  return <HeaderBackButton label="Bookshelf" onPress={onPress} />;
}

export default function RootLayout() {
  useEffect(() => {
    void hydrateLocalStories();
  }, []);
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
