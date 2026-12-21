/**
 * Pastoral Storybook & Tactile Linen design tokens (docs/design/design-blueprint.md).
 * Light-only v1 (Colors.dark mirrors light). All foreground/background pairs are WCAG 2.2 AA verified.
 */

import '@/global.css';

import { Platform, type ViewStyle } from 'react-native';

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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
/** Readable single-column measure for Bookshelf, Library, and Settings screens. */
export const BookshelfMaxWidth = 560;

/**
 * Pastoral Storybook palette: warm unbleached rag paper, moss & meadow greens,
 * walnut & chestnut browns, and restrained terracotta clay for recording/errors.
 * Watercolor washes are strictly decorative and never used for text or controls.
 */
export const Palette = {
  // Surfaces & paper hierarchy (Hybrid Prototype: warm cream canvas, crisp white cards/inputs, soft sage/blush accents)
  parchment: '#FFFAF1',
  vellum: '#F8F0E4',
  page: '#FFFAF1',
  paper: '#FFFAF1',
  card: '#FFFDFA',
  linenInset: '#FFFDFA',
  vellumButton: '#E3E9DF',
  vellumButtonPressed: '#D0DDCE',
  hairline: '#E2D3BF',
  cardBorder: '#E2D3BF',
  bevelEdge: '#DFCBB2',
  bevelStrong: '#BD9B7D',
  insetTopBorder: '#D6C4AE',
  shelfWoodLight: '#BD9B7D',
  shelfWood: '#8A6D4F',
  shelfWoodDark: '#695038',

  // Chair Blue & warm prototype inks
  inkStrong: '#162230',
  ink: '#302F32',
  muted: '#68635E',
  chestnut: '#78553F',
  biscuitTint: '#F8F0E4',
  brass: '#A4844F',

  // Chair Blue primary (keeps legacy token names for compatibility)
  leaf: '#1D2C3C',
  mossTop: '#273A4E',
  moss: '#1D2C3C',
  mossBottom: '#162230',
  mossPressed: '#14202D',
  mossBorder: '#162230',
  sage: '#657B68',
  sageLight: '#7E9681',
  sageSoft: '#F0F3EB',
  sageButton: '#4E6647',
  sageButtonPressed: '#3D5237',
  meadowTint: '#E3E9DF',
  meadowInk: '#354B38',
  green: '#E3E9DF',
  greenText: '#354B38',
  leafLine: '#657B68',

  // Soft pastel washes & Blush accents
  sageWash: '#CAD8C7',
  biscuitWash: '#E8D8C6',
  ochreWash: '#E8D6A8',
  clayWash: '#F5E4E3',
  blushWash: '#F5E1E3',
  blushSoft: '#F5E6E7',
  blushBorder: '#DBB5BD',
  butterWash: '#E8D6A8',
  flower: '#AA6E7B',

  // Soft pastel book & personal cover tiles
  thumbBook: '#DCE6D8',
  thumbBookLight: '#F0F3EB',
  thumbBookInk: '#455C48',
  thumbPersonal: '#F0D6DB',
  thumbPersonalLight: '#F5E4E3',
  thumbPersonalInk: '#784B58',

  // Quiet semantic & media chrome (prototype berry/blush recording & stop states)
  recordBerryTop: '#A84759',
  recordBerry: '#9B3F50',
  recordBerryRim: '#813F50',
  rose: '#AA6E7B',
  errorTint: '#F5E4E3',
  errorRule: '#DBB5BD',
  errorInk: '#813F50',
  notice: '#F5E4E3',
  stop: '#F5DCE0',
  stopInk: '#813F50',
  error: '#813F50',
  playerChrome: '#162230',
  playerSurface: '#1D2C3C',
  playerInk: '#FFFAF1',
  playerMuted: '#CFC5B4',
  playerPanel: 'rgba(22, 34, 48, 0.84)',
  scrim: 'rgba(29, 44, 60, 0.56)',
  playScrim: 'rgba(22, 34, 48, 0.36)',
  playLabel: 'rgba(22, 34, 48, 0.78)',
  white: '#FFFDF8',
  black: '#162230',
} as const;

const lightColors = {
  text: Palette.ink,
  background: Palette.parchment,
  backgroundElement: Palette.card,
  backgroundSelected: Palette.meadowTint,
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
  cardGap: 14,
  touchTarget: Platform.select({ android: 48, default: 44 }) ?? 44,
} as const;

export const Radii = {
  xs: 4,
  sm: 8,
  bookEdge: 8,
  md: 12,
  lg: 14,
  xl: 16,
  viewfinder: 18,
  pill: 999,
} as const;

export const Shadows = {
  card: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 4px rgba(58, 49, 40, 0.05)',
      },
      default: {},
    }),
  },
  button: {
    shadowColor: '#162230',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 10px rgba(22, 34, 48, 0.10)',
      },
      default: {},
    }),
  },
  buttonPressed: {
    shadowColor: '#162230',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 3px rgba(22, 34, 48, 0.08)',
      },
      default: {},
    }),
  },
  vellumButton: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 3px rgba(58, 49, 40, 0.05)',
      },
      default: {},
    }),
  },
  book: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 3px rgba(58, 49, 40, 0.06)',
      },
      default: {},
    }),
  },
  shelf: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 3px rgba(58, 49, 40, 0.05)',
      },
      default: {},
    }),
  },
  floating: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 12px rgba(58, 49, 40, 0.08)',
      },
      default: {},
    }),
  },
  inset: {
    ...Platform.select({
      web: {
        boxShadow: 'none',
      },
      default: {},
    }),
  },
  // Backward-compatible aliases
  choice: {
    shadowColor: '#3A3128',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
    ...Platform.select({
      web: { boxShadow: '0 2px 0 rgba(173, 140, 104, 0.16)' },
      default: {},
    }),
  },
  tab: {
    shadowColor: '#657B68',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
    ...Platform.select({
      web: { boxShadow: '0 2px 7px rgba(101, 123, 104, 0.15)' },
      default: {},
    }),
  },
  dialog: {
    shadowColor: '#302A2A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 32,
    elevation: 12,
    ...Platform.select({
      web: { boxShadow: '0 12px 32px rgba(48, 42, 42, 0.18)' },
      default: {},
    }),
  },
} satisfies Record<string, ViewStyle>;

/** Shared clean surface recipes matching the Hybrid Prototype direction. */
export const Tactile = {
  bookplateCard: {
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 15,
    ...Shadows.card,
  } satisfies ViewStyle,
  insetField: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Palette.insetTopBorder,
    borderRadius: 10,
    backgroundColor: Palette.linenInset,
  } satisfies ViewStyle,
  primaryButtonSurface: {
    backgroundColor: Palette.moss,
    borderWidth: 0,
    ...Shadows.button,
  } satisfies ViewStyle,
  secondaryButtonSurface: {
    backgroundColor: Palette.vellumButton,
    borderWidth: 0,
  } satisfies ViewStyle,
} as const;

const SANS_BODY = Platform.select({ ios: 'System', android: 'sans-serif', web: 'var(--font-body)' }) ?? 'System';

export const FontFamily = {
  body: SANS_BODY,
  bodyMedium: SANS_BODY,
  bodySemiBold: SANS_BODY,
  bodyBold: SANS_BODY,
  bodyItalic: SANS_BODY,
  displayMedium: webFontFallback('Lora_500Medium', 'var(--font-display)'),
  displaySemiBold: webFontFallback('Lora_600SemiBold', 'var(--font-display)'),
  displayItalic: webFontFallback('Lora_500Medium_Italic', 'var(--font-display)'),
} as const;

function webFontFallback(loadedFont: string, webFallback: string) {
  return Platform.select({ web: `${loadedFont}, ${webFallback}`, default: loadedFont }) ?? loadedFont;
}
