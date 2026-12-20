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
  // Surfaces & paper hierarchy
  parchment: '#F3EADB',
  vellum: '#F9F5EC',
  page: '#F3EADB',
  paper: '#F3EADB',
  card: '#FFFDF8',
  linenInset: '#ECE5D5',
  vellumButton: '#EFE8D9',
  vellumButtonPressed: '#E4DAC6',
  hairline: '#E2D7C3',
  cardBorder: '#E2D7C3',
  bevelEdge: '#D5C7AE',
  bevelStrong: '#BD9B7D',
  insetTopBorder: '#C8B99F',
  shelfWoodLight: '#BD9B7D',
  shelfWood: '#8A6D4F',
  shelfWoodDark: '#695038',

  // Chair-fabric inks & warm neutrals (sampled from chair-fabric-reference.jpeg)
  inkStrong: '#162230',
  ink: '#1D2C3C',
  muted: '#566370',
  chestnut: '#78553F',
  biscuitTint: '#EDE2CE',
  brass: '#A4844F',

  // Chair Blue primary & slate accents (keeps legacy token names for compatibility)
  leaf: '#1D2C3C',
  mossTop: '#2D4157',
  moss: '#1D2C3C',
  mossBottom: '#162230',
  mossPressed: '#111B26',
  mossBorder: '#14202D',
  sage: '#6E8465',
  sageLight: '#859B79',
  sageButton: '#4E6647',
  sageButtonPressed: '#3D5237',
  meadowTint: '#DFE7EE',
  meadowInk: '#1D2C3C',
  green: '#DFE7EE',
  greenText: '#1D2C3C',
  leafLine: '#5E7185',

  // Decorative watercolor washes (low contrast, non-interactive only)
  sageWash: '#C6D4DE',
  biscuitWash: '#E8D8C6',
  ochreWash: '#E8D6A8',
  clayWash: '#EBD7CE',
  blushWash: '#EBD7CE',
  butterWash: '#E8D6A8',
  flower: '#C88E7B',

  // Bound-book cover fallbacks
  thumbBook: '#2D4157',
  thumbBookLight: '#DFE7EE',
  thumbBookInk: '#1D2C3C',
  thumbPersonal: '#78553F',
  thumbPersonalLight: '#EDE2CE',
  thumbPersonalInk: '#6B4834',

  // Quiet semantic & media chrome
  recordBerryTop: '#C1655B',
  recordBerry: '#B3574E',
  recordBerryRim: '#8C4038',
  rose: '#B67A72',
  errorTint: '#F3E2DC',
  errorRule: '#B67A72',
  errorInk: '#7D3637',
  notice: '#F3E2DC',
  stop: '#F3E2DC',
  stopInk: '#7D3637',
  error: '#7D3637',
  playerChrome: '#162230',
  playerSurface: '#1D2C3C',
  playerInk: '#F9F5EC',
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
  bookEdge: 10,
  md: 14,
  lg: 16,
  xl: 20,
  viewfinder: 28,
  pill: 999,
} as const;

export const Shadows = {
  card: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: '0 3px 10px rgba(47, 41, 34, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
      },
      default: {},
    }),
  },
  button: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 10px rgba(47, 41, 34, 0.15), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
      },
      default: {},
    }),
  },
  buttonPressed: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 1,
    ...Platform.select({
      web: {
        boxShadow: '0 1px 3px rgba(47, 41, 34, 0.12), inset 0 1px 2px rgba(47, 41, 34, 0.14)',
      },
      default: {},
    }),
  },
  vellumButton: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: '0 2px 6px rgba(47, 41, 34, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
      },
      default: {},
    }),
  },
  book: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 3,
    ...Platform.select({
      web: {
        boxShadow: '2px 3px 6px rgba(47, 41, 34, 0.16), inset 3px 0 3px rgba(47, 41, 34, 0.14)',
      },
      default: {},
    }),
  },
  shelf: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 3,
    ...Platform.select({
      web: {
        boxShadow: '0 3px 6px rgba(47, 41, 34, 0.22), inset 0 1px 0 rgba(255, 245, 230, 0.35)',
      },
      default: {},
    }),
  },
  floating: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    elevation: 10,
    ...Platform.select({
      web: {
        boxShadow: '0 12px 28px rgba(47, 41, 34, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
      },
      default: {},
    }),
  },
  inset: {
    ...Platform.select({
      web: {
        boxShadow: 'inset 0 2px 4px rgba(47, 41, 34, 0.08), 0 1px 0 rgba(255, 253, 248, 0.85)',
      },
      default: {},
    }),
  },
  // Backward-compatible aliases
  choice: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(47, 41, 34, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.85)' },
      default: {},
    }),
  },
  tab: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
    ...Platform.select({
      web: { boxShadow: '0 3px 10px rgba(47, 41, 34, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)' },
      default: {},
    }),
  },
  dialog: {
    shadowColor: '#2F2922',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.22,
    shadowRadius: 40,
    elevation: 16,
    ...Platform.select({
      web: { boxShadow: '0 16px 40px rgba(47, 41, 34, 0.24)' },
      default: {},
    }),
  },
} satisfies Record<string, ViewStyle>;

/** Shared tactile surface recipes matching docs/design/design-blueprint.md. */
export const Tactile = {
  bookplateCard: {
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelEdge,
    borderRadius: Radii.xl,
    ...Shadows.card,
  } satisfies ViewStyle,
  insetField: {
    minHeight: 48,
    paddingHorizontal: SpacingScale.md + 2,
    paddingVertical: SpacingScale.sm + 2,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderTopColor: Palette.insetTopBorder,
    borderRadius: Radii.md,
    backgroundColor: Palette.linenInset,
    ...Shadows.inset,
  } satisfies ViewStyle,
  primaryButtonSurface: {
    backgroundColor: Palette.moss,
    borderWidth: 1,
    borderColor: Palette.mossBorder,
    borderTopColor: Palette.mossTop,
    borderBottomWidth: 2,
    borderBottomColor: Palette.mossPressed,
    ...Shadows.button,
    ...Platform.select({
      web: {
        backgroundImage: `linear-gradient(180deg, ${Palette.mossTop} 0%, ${Palette.moss} 52%, ${Palette.mossBottom} 100%)`,
      } as ViewStyle,
      default: {},
    }),
  } satisfies ViewStyle,
  secondaryButtonSurface: {
    backgroundColor: Palette.vellumButton,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelStrong,
    ...Shadows.vellumButton,
    ...Platform.select({
      web: {
        backgroundImage: `linear-gradient(180deg, ${Palette.card} 0%, ${Palette.vellumButton} 100%)`,
      } as ViewStyle,
      default: {},
    }),
  } satisfies ViewStyle,
} as const;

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
