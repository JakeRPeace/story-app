import { Lora_500Medium } from '@expo-google-fonts/lora/500Medium';
import { Lora_500Medium_Italic } from '@expo-google-fonts/lora/500Medium_Italic';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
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
    Lora_500Medium,
    Lora_500Medium_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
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
            headerTintColor: Palette.berry,
            headerTitleStyle: { color: Palette.ink, fontFamily: FontFamily.serif },
          }}>
          <Stack.Screen name="index" options={{ title: 'Bookshelf', headerShown: false }} />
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
