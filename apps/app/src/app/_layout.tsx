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
import { FontFamily, Palette } from '@/constants/theme';
import { hydrateLocalStories } from '@/data';
import { AuthProvider } from '@/auth/auth-provider';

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
            options={({ route }) => {
              // The header is the Player's only way back (no in-page link); a deep link
              // with no history still returns to the originating Bookshelf.
              const bookshelfId = (route.params as { bookshelfId?: string } | undefined)?.bookshelfId;
              return {
              title: 'Story',
              headerBackTitle: 'Bookshelf',
              headerShown: true,
              headerLeft: ({ canGoBack }: { canGoBack?: boolean }) => canGoBack
                ? <HeaderBackButton label="Bookshelf" onPress={() => router.back()} />
                : bookshelfId
                  ? <HeaderBackButton label="Bookshelf" onPress={() => router.replace({ pathname: '/bookshelf/[id]', params: { id: bookshelfId } })} />
                  : null,
            };
            }}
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
