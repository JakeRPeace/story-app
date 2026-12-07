/**
 * Native uses the static LaunchScreen storyboard from expo-splash-screen until
 * RootLayout calls SplashScreen.hideAsync(). Avoid a JS Reanimated/expo-image
 * overlay that can stall on iOS and cover the app with a blank tan screen.
 */
export function AnimatedSplashOverlay() {
  return null;
}
