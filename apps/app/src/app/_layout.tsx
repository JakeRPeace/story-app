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
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { FontFamily, Palette } from '@/constants/theme';
import { hydrateLocalStories } from '@/data';
import { AuthProvider } from '@/auth/auth-provider';

SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: 'index',
};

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
            options={{ title: 'Bookshelf', headerBackTitle: 'Your Library', headerShown: true }}
          />
          <Stack.Screen name="auth/callback" options={{ title: 'Sign in', headerShown: false }} />
          <Stack.Screen
            name="record"
            options={{
              title: 'Record a Story',
              headerBackTitle: 'Bookshelf',
              headerShown: true,
            }}
          />
          <Stack.Screen
            name="story/[id]"
            options={{ title: 'Story', headerBackTitle: 'Bookshelf', headerShown: true }}
          />
        </Stack>
      </AuthProvider>
    </ThemeProvider>
  );
}
