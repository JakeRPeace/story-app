/**
 * Below are the colors that are used in the app. Watercolor Garden v1 is light-only (Colors.dark mirrors light).
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform, type ViewStyle } from 'react-native';

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-body)',
    serif: 'var(--font-display)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
/** Readable width for list content such as Bookshelf Story cards (web, tablet landscape). */
export const BookshelfMaxWidth = 600;

/** Watercolor Garden palette. Watercolor washes are decorative only. */
export const Palette = {
  ink: '#433e35',
  inkStrong: '#3e3a32',
  leaf: '#465642',
  muted: '#6c6757',
  sage: '#718567',
  sageLight: '#859873',
  sageButton: '#566b4a',
  sageButtonPressed: '#46583d',
  sageWash: '#bfd0ad',
  blushWash: '#eed0c7',
  butterWash: '#ead9a9',
  leafLine: '#738765',
  flower: '#d78f88',
  recordBerry: '#bd6d69',
  /** Contrast-safe rose accent for borders and small UI details. */
  rose: '#9e5c60',
  paper: '#faf6eb',
  page: '#f8f3e7',
  notice: '#f4e1dc',
  green: '#e2e9d9',
  greenText: '#3d5138',
  card: '#fffdf7',
  cardBorder: '#e4dac6',
  thumbPersonal: '#eed0c7',
  thumbPersonalInk: '#703f3f',
  thumbBook: '#dce6d8',
  thumbBookInk: '#3b5137',
  stop: '#f5dce0',
  stopInk: '#813f50',
  error: '#7a3948',
  playerChrome: '#37352e',
  scrim: '#302a2a99', // Dialog backdrop.
  playScrim: '#00000059', // 35% black play overlay.
  playLabel: '#0000008c', // 55% black play label background.
  white: '#ffffff',
  black: '#000000',
} as const;

const lightColors = {
  text: Palette.ink,
  background: Palette.page,
  backgroundElement: Palette.card,
  backgroundSelected: Palette.green,
  textSecondary: Palette.muted,
} as const;

// V1 uses the light palette for both system appearances.
export const Colors = { light: lightColors, dark: lightColors } as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const SpacingScale = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  gutter: 24,
  touchTarget: Platform.select({ android: 48, default: 44 }) ?? 44,
} as const;

export const Radii = { sm: 8, md: 12, lg: 14, xl: 20, pill: 24 } as const;

export const Shadows = {
  button: {
    shadowColor: '#775249',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0x22 / 255,
    shadowRadius: 10,
    elevation: 4,
    ...Platform.select({ web: { boxShadow: '0 4px 10px #77524922' }, default: {} }),
  },
  choice: {
    shadowColor: '#ad8c68',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 0,
    elevation: 2,
    ...Platform.select({ web: { boxShadow: '0 2px 0 #ad8c6840' }, default: {} }),
  },
  tab: {
    shadowColor: '#657b68',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 7,
    elevation: 2,
    ...Platform.select({ web: { boxShadow: '0 2px 7px #657b6826' }, default: {} }),
  },
  dialog: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.2,
    shadowRadius: 80,
    elevation: 20,
    ...Platform.select({ web: { boxShadow: '0 20px 80px #00000033' }, default: {} }),
  },
} satisfies Record<string, ViewStyle>;

export const FontFamily = {
  body: webFontFallback('Lora_400Regular', 'var(--font-body)'),
  bodyMedium: webFontFallback('Lora_500Medium', 'var(--font-body)'),
  bodySemiBold: webFontFallback('Lora_600SemiBold', 'var(--font-body)'),
  bodyBold: webFontFallback('Lora_700Bold', 'var(--font-body)'),
  bodyItalic: webFontFallback('Lora_500Medium_Italic', 'var(--font-body)'),
  displayMedium: webFontFallback('CormorantGaramond_500Medium', 'var(--font-display)'),
  displaySemiBold: webFontFallback('CormorantGaramond_600SemiBold', 'var(--font-display)'),
  displayItalic: webFontFallback('CormorantGaramond_500Medium_Italic', 'var(--font-display)'),
} as const;

function webFontFallback(loadedFont: string, webFallback: string) {
  return Platform.select({ web: `${loadedFont}, ${webFallback}`, default: loadedFont }) ?? loadedFont;
}
