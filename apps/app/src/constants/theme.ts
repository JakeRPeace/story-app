/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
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
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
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

/** Light theme colors; player surfaces remain dark. */
export const Palette = {
  ink: '#302f32',
  muted: '#68635e',
  berry: '#83515d',
  berryPressed: '#6f3e4b',
  /** Accents only, never body text. */
  rose: '#aa6e7b',
  clay: '#9b695e',
  sage: '#657b68',
  camel: '#c7a47e',
  paper: '#fffaf1',
  page: '#f3eadb',
  pink: '#f5e1e3',
  notice: '#f5e4e3', // Notice background.
  green: '#e3e9df',
  greenText: '#354b38',
  card: '#fffaf2',
  cardBorder: '#e2d3bf',
  thumbPersonal: '#f0d6db',
  thumbPersonalInk: '#784b58',
  thumbBook: '#dce6d8',
  thumbBookInk: '#455c48',
  stop: '#f5dce0',
  stopInk: '#813f50',
  error: '#9b3f50',
  playerChrome: '#37353a',
  scrim: '#302a2a99', // Dialog backdrop.
  playScrim: '#00000059', // 35% black play overlay.
  playLabel: '#0000008c', // 55% black play label background.
  white: '#ffffff',
  black: '#000000',
} as const;

const lightColors = {
  text: Palette.ink,
  background: Palette.paper,
  backgroundElement: Palette.green,
  backgroundSelected: Palette.card,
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
  serif: 'Lora_500Medium',
  serifItalic: 'Lora_500Medium_Italic',
  sans: 'DMSans_400Regular',
  sansMedium: 'DMSans_500Medium',
  sansSemiBold: 'DMSans_600SemiBold',
  sansBold: 'DMSans_700Bold',
} as const;
