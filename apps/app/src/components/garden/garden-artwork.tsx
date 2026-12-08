import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import { Palette } from '@/constants/theme';

export type GardenArtworkVariant =
  | 'sprig'
  | 'storybook'
  | 'reading-nook'
  | 'book-cover'
  | 'personal-cover'
  | 'laurel'
  | 'choice-book'
  | 'choice-lantern'
  | 'medallion-fern'
  | 'medallion-wildflower'
  | 'medallion-bird'
  | 'medallion-book'
  | 'icon-settings'
  | 'icon-back'
  | 'icon-chevron'
  | 'icon-plus'
  | 'icon-check'
  | 'icon-link'
  | 'icon-camera-flip'
  | 'icon-user';

type GardenArtworkProps = {
  variant: GardenArtworkVariant;
  style?: StyleProp<ViewStyle>;
  color?: string;
};

function flattenViewStyle(style?: StyleProp<ViewStyle>): ViewStyle | undefined {
  if (!style) return undefined;
  if (typeof StyleSheet?.flatten === 'function') {
    return StyleSheet.flatten(style) ?? undefined;
  }
  const merged: Record<string, unknown> = {};
  const visit = (item: StyleProp<ViewStyle>) => {
    if (!item) return;
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    if (typeof item === 'object') {
      Object.assign(merged, item);
    }
  };
  visit(style);
  return Object.keys(merged).length > 0 ? (merged as ViewStyle) : undefined;
}

function viewBoxFor(variant: GardenArtworkVariant): string {
  switch (variant) {
    case 'sprig':
      return '0 0 150 90';
    case 'storybook':
      return '0 0 220 124';
    case 'reading-nook':
      return '0 0 320 180';
    case 'book-cover':
    case 'personal-cover':
      return '0 0 72 96';
    case 'laurel':
      return '0 0 140 36';
    case 'choice-book':
    case 'choice-lantern':
      return '0 0 120 96';
    case 'medallion-fern':
    case 'medallion-wildflower':
    case 'medallion-bird':
    case 'medallion-book':
      return '0 0 48 48';
    default:
      return '0 0 24 24';
  }
}

/** Original, decorative Pastoral Storybook botanical line art & minimal icons. */
export function GardenArtwork({ variant, style, color }: GardenArtworkProps) {
  const flat = flattenViewStyle(style);
  const hasExplicitBounds =
    flat?.width !== undefined ||
    flat?.height !== undefined ||
    flat?.position === 'absolute';

  return (
    <View
      style={hasExplicitBounds ? style : [styles.fill, style]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none">
      <Svg
        width="100%"
        height="100%"
        viewBox={viewBoxFor(variant)}
        preserveAspectRatio="xMidYMid meet">
        {variant === 'sprig' ? <Sprig />
          : variant === 'storybook' ? <Storybook />
            : variant === 'reading-nook' ? <ReadingNook />
              : variant === 'book-cover' ? <BookCover />
                : variant === 'personal-cover' ? <PersonalCover />
                  : variant === 'laurel' ? <Laurel color={color} />
                    : variant === 'choice-book' ? <ChoiceBook />
                      : variant === 'choice-lantern' ? <ChoiceLantern />
                        : variant === 'medallion-fern' ? <MedallionFern />
                          : variant === 'medallion-wildflower' ? <MedallionWildflower />
                            : variant === 'medallion-bird' ? <MedallionBird />
                              : variant === 'medallion-book' ? <MedallionBook />
                                : <BotanicalGlyph variant={variant} color={color} />}
      </Svg>
    </View>
  );
}

function Sprig() {
  return (
    <>
      <Ellipse cx="58" cy="58" rx="48" ry="23" fill={Palette.sageWash} opacity={0.26} />
      <Ellipse cx="114" cy="30" rx="34" ry="18" fill={Palette.biscuitWash} opacity={0.34} />
      <Path d="M10 82 C34 68 52 55 72 44 C94 32 115 21 141 11" fill="none" stroke={Palette.leafLine} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M30 71 C16 68 12 59 17 50 C28 50 35 58 30 71Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M29 70 C25 63 21 57 17 52" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M49 59 C38 53 36 44 42 36 C53 40 57 49 49 59Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M49 58 C47 50 45 44 42 38" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M68 47 C58 38 60 29 68 23 C77 30 78 39 68 47Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M68 46 C67 38 67 31 68 25" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M85 38 C89 25 97 22 106 26 C103 37 95 42 85 38Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M86 38 C92 33 98 29 103 27" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M107 26 C109 14 116 10 125 13 C124 24 118 29 107 26Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M108 26 C113 20 118 16 122 14" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M62 52 C68 62 77 65 86 60 C82 51 73 47 62 52Z" fill={Palette.biscuitWash} stroke={Palette.chestnut} strokeWidth={0.95} opacity={0.9} />
      <Circle cx="139" cy="11" r="3" fill={Palette.brass} opacity={0.85} />
      <Circle cx="94" cy="36" r="2.2" fill={Palette.chestnut} opacity={0.75} />
    </>
  );
}

function Storybook() {
  return (
    <>
      <Ellipse cx="102" cy="76" rx="92" ry="34" fill={Palette.sageWash} opacity={0.28} />
      <Ellipse cx="144" cy="84" rx="62" ry="26" fill={Palette.biscuitWash} opacity={0.34} />
      <Path d="M32 95 C29 77 35 60 50 46 M188 96 C191 76 185 60 170 46" fill="none" stroke={Palette.leafLine} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M39 76 C23 74 18 66 21 57 C32 56 40 64 39 76Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M181 76 C197 74 202 66 199 57 C188 56 180 64 181 76Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M44 61 C32 54 32 45 39 39 C49 44 52 53 44 61Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M176 61 C188 54 188 45 181 39 C171 44 168 53 176 61Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1.1} />
      {/* Sprouting botanical sprig from center binding */}
      <Path d="M110 66 C110 47 118 32 132 18" fill="none" stroke={Palette.leafLine} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M114 48 C103 45 100 38 104 31 C113 33 117 40 114 48Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M121 36 C125 25 133 22 140 26 C137 35 130 39 121 36Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1} />
      <Circle cx="133" cy="17" r="2.6" fill={Palette.brass} />
      {/* Clothbound cover & warm rag pages */}
      <Path d="M109 96 C88 81 62 82 43 91 L43 102 C67 92 88 94 109 108Z" fill={Palette.moss} stroke={Palette.leaf} strokeWidth={1.3} />
      <Path d="M111 96 C132 81 158 82 177 91 L177 102 C153 92 132 94 111 108Z" fill={Palette.moss} stroke={Palette.leaf} strokeWidth={1.3} />
      <Path d="M108 94 C91 79 67 78 48 86 L48 48 C72 44 93 52 108 66Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M112 94 C129 79 153 78 172 86 L172 48 C148 44 127 52 112 66Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M110 67 L110 96" fill="none" stroke={Palette.chestnut} strokeWidth={1.4} />
      <Path d="M57 56 C73 54 87 59 101 69 M163 56 C147 54 133 59 119 69" fill="none" stroke={Palette.bevelEdge} strokeWidth={1.1} />
      <Path d="M57 65 C73 63 87 68 101 77 M163 65 C147 63 133 68 119 77" fill="none" stroke={Palette.bevelEdge} strokeWidth={1.1} />
      <Circle cx="110" cy="96" r="2.4" fill={Palette.brass} />
    </>
  );
}

function ReadingNook() {
  return (
    <>
      <Ellipse cx="153" cy="116" rx="136" ry="48" fill={Palette.ochreWash} opacity={0.34} />
      <Ellipse cx="88" cy="58" rx="68" ry="44" fill={Palette.sageWash} opacity={0.32} />
      <Ellipse cx="236" cy="92" rx="64" ry="38" fill={Palette.biscuitWash} opacity={0.36} />

      <Rect x="31" y="24" width="76" height="82" rx="6" fill={Palette.vellum} stroke={Palette.shelfWood} strokeWidth={3.6} />
      <Rect x="39" y="32" width="28" height="31" fill={Palette.meadowTint} />
      <Rect x="71" y="32" width="28" height="31" fill="#D2DEC9" />
      <Rect x="39" y="67" width="28" height="30" fill="#C7D6BC" />
      <Rect x="71" y="67" width="28" height="30" fill={Palette.meadowTint} />
      <Line x1="69" y1="32" x2="69" y2="98" stroke={Palette.shelfWood} strokeWidth={2.8} />
      <Line x1="39" y1="65" x2="99" y2="65" stroke={Palette.shelfWood} strokeWidth={2.8} />

      <Rect x="247" y="45" width="44" height="68" rx="4" fill={Palette.shelfWoodLight} stroke={Palette.shelfWood} strokeWidth={1.4} />
      <Line x1="252" y1="62" x2="286" y2="62" stroke={Palette.vellum} strokeWidth={2.2} />
      <Line x1="252" y1="79" x2="286" y2="79" stroke={Palette.vellum} strokeWidth={2.2} />
      <Line x1="252" y1="96" x2="286" y2="96" stroke={Palette.vellum} strokeWidth={2.2} />
      <Rect x="254" y="50" width="4.5" height="10" rx="1" fill={Palette.chestnut} />
      <Rect x="263" y="50" width="4.5" height="10" rx="1" fill={Palette.moss} />
      <Rect x="272" y="50" width="4.5" height="10" rx="1" fill={Palette.brass} />

      <Path d="M15 140 C17 119 26 108 38 101 M18 125 C9 118 8 110 13 104 C23 109 25 117 18 125Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.3} />
      <Path d="M27 113 C28 102 35 97 43 100 C43 110 37 115 27 113Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1.3} />
      <Path d="M13 140 L13 151 M19 140 L22 151" stroke={Palette.shelfWood} strokeWidth={3.6} strokeLinecap="round" />

      <Path d="M118 127 C119 98 131 80 158 78 C185 76 200 96 201 127 L194 137 L125 137Z" fill={Palette.moss} stroke={Palette.leaf} strokeWidth={1.6} />
      <Path d="M129 113 C138 103 180 103 190 113 L194 132 L125 132Z" fill={Palette.sage} />
      <Path d="M117 120 C106 119 101 125 101 134 L124 137 L128 126Z" fill={Palette.sageLight} />
      <Path d="M193 126 L199 119 C209 120 213 127 212 136 L194 137Z" fill={Palette.sageLight} />
      <Rect x="128" y="135" width="10" height="19" rx="1.5" fill={Palette.shelfWoodDark} />
      <Rect x="184" y="135" width="10" height="19" rx="1.5" fill={Palette.shelfWoodDark} />

      <Path d="M149 125 C140 117 132 117 126 120 L126 135 C135 131 142 133 149 139Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.3} />
      <Path d="M151 125 C160 117 168 117 174 120 L174 135 C165 131 158 133 151 139Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.3} />
      <Line x1="150" y1="125" x2="150" y2="138" stroke={Palette.chestnut} strokeWidth={1.1} />

      <G opacity={0.92}>
        <Path d="M222 134 C225 120 228 110 236 102" fill="none" stroke={Palette.leafLine} strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M230 118 C219 116 216 109 220 103 C228 105 232 111 230 118Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
        <Path d="M233 111 C234 102 241 98 247 101 C246 109 241 113 233 111Z" fill={Palette.meadowTint} stroke={Palette.leafLine} strokeWidth={1} />
        <Circle cx="239" cy="100" r="2.2" fill={Palette.brass} />
      </G>
    </>
  );
}

/** Linen-bound moss green storybook cover art (72x96). */
function BookCover() {
  return (
    <>
      <Rect x="0" y="0" width="72" height="96" fill={Palette.thumbBook} />
      <Ellipse cx="52" cy="24" rx="26" ry="20" fill={Palette.sageLight} opacity={0.35} />
      <Ellipse cx="24" cy="76" rx="28" ry="22" fill={Palette.leaf} opacity={0.28} />
      {/* Subtle gilded double bookplate frame */}
      <Rect x="10" y="9" width="53" height="78" rx="4" fill="none" stroke={Palette.ochreWash} strokeWidth={0.9} opacity={0.55} />
      {/* Small botanical stem flourish at bottom */}
      <Path d="M22 76 C30 71 42 71 50 76" fill="none" stroke={Palette.vellum} strokeWidth={1.1} opacity={0.75} strokeLinecap="round" />
      <Path d="M36 73 C33 67 34 62 36 59 C38 62 39 67 36 73Z" fill={Palette.vellum} opacity={0.7} />
      <Path d="M29 73 C25 70 24 66 27 64 C30 65 31 69 29 73Z" fill={Palette.sageWash} opacity={0.75} />
      <Path d="M43 73 C47 70 48 66 45 64 C42 65 41 69 43 73Z" fill={Palette.sageWash} opacity={0.75} />
    </>
  );
}

/** Warm chestnut-linen Personal Story cover with cream heart & botanical sprig (72x96). */
function PersonalCover() {
  return (
    <>
      <Rect x="0" y="0" width="72" height="96" fill={Palette.thumbPersonal} />
      <Ellipse cx="48" cy="24" rx="28" ry="22" fill={Palette.shelfWoodLight} opacity={0.28} />
      <Ellipse cx="26" cy="78" rx="26" ry="20" fill={Palette.inkStrong} opacity={0.18} />
      <Rect x="10" y="9" width="53" height="78" rx="4" fill="none" stroke={Palette.biscuitWash} strokeWidth={0.9} opacity={0.5} />
      {/* Cream heart */}
      <Path
        d="M36 62 C27 54 20 46 20 37 C20 29 29 26 36 34 C43 26 52 29 52 37 C52 46 45 54 36 62Z"
        fill={Palette.vellum}
        opacity={0.92}
      />
      {/* Delicate sprig across lower right */}
      <Path d="M40 60 C46 52 52 44 56 34" fill="none" stroke={Palette.sageWash} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M46 52 C42 47 43 42 47 40 C50 43 50 48 46 52Z" fill={Palette.sageWash} opacity={0.9} />
      <Path d="M51 44 C54 40 58 40 60 43 C58 47 54 47 51 44Z" fill={Palette.meadowTint} opacity={0.85} />
    </>
  );
}

function Laurel({ color = Palette.leafLine }: { color?: string }) {
  return (
    <>
      <Path d="M18 18 C36 27 54 27 68 18" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M122 18 C104 27 86 27 72 18" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M32 21 C26 15 27 10 32 9 C36 12 36 17 32 21Z" fill={Palette.sageWash} stroke={color} strokeWidth={1} />
      <Path d="M48 24 C43 17 45 12 50 11 C53 15 53 20 48 24Z" fill={Palette.meadowTint} stroke={color} strokeWidth={1} />
      <Path d="M108 21 C114 15 113 10 108 9 C104 12 104 17 108 21Z" fill={Palette.sageWash} stroke={color} strokeWidth={1} />
      <Path d="M92 24 C97 17 95 12 90 11 C87 15 87 20 92 24Z" fill={Palette.meadowTint} stroke={color} strokeWidth={1} />
      <Circle cx="70" cy="18" r="2.4" fill={Palette.brass} />
    </>
  );
}

function ChoiceBook() {
  return (
    <>
      <Ellipse cx="60" cy="54" rx="44" ry="26" fill={Palette.sageWash} opacity={0.32} />
      <Path d="M59 72 C44 62 28 62 16 68 L16 74 C31 68 45 69 59 78Z" fill={Palette.moss} stroke={Palette.leaf} strokeWidth={1.2} />
      <Path d="M61 72 C76 62 92 62 104 68 L104 74 C89 68 75 69 61 78Z" fill={Palette.moss} stroke={Palette.leaf} strokeWidth={1.2} />
      <Path d="M59 70 C47 60 31 59 20 64 L20 34 C35 31 49 37 59 48Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d="M61 70 C73 60 89 59 100 64 L100 34 C85 31 71 37 61 48Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d="M27 42 C38 40 47 44 54 50 M93 42 C82 40 73 44 66 50" fill="none" stroke={Palette.bevelEdge} strokeWidth={1.1} />
      <Path d="M27 51 C38 49 47 53 54 59 M93 51 C82 49 73 53 66 59" fill="none" stroke={Palette.bevelEdge} strokeWidth={1.1} />
      <Path d="M60 48 C62 34 68 24 76 16" fill="none" stroke={Palette.leafLine} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M65 34 C58 32 57 26 60 22 C66 24 68 29 65 34Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.9} />
    </>
  );
}

function ChoiceLantern() {
  return (
    <>
      <Ellipse cx="60" cy="54" rx="42" ry="28" fill={Palette.ochreWash} opacity={0.38} />
      <Ellipse cx="60" cy="52" rx="18" ry="18" fill={Palette.ochreWash} opacity={0.65} />
      {/* Lantern frame */}
      <Path d="M50 22 C50 15 70 15 70 22" fill="none" stroke={Palette.chestnut} strokeWidth={1.8} strokeLinecap="round" />
      <Rect x="44" y="23" width="32" height="6" rx="3" fill={Palette.shelfWood} stroke={Palette.ink} strokeWidth={1.2} />
      <Rect x="47" y="29" width="26" height="40" rx="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.5} />
      <Path d="M60 39 C64 46 65 51 60 55 C55 51 56 46 60 39Z" fill={Palette.brass} />
      <Rect x="57" y="55" width="6" height="12" rx="1" fill={Palette.vellum} stroke={Palette.bevelStrong} strokeWidth={1} />
      <Rect x="42" y="69" width="36" height="6" rx="3" fill={Palette.shelfWood} stroke={Palette.ink} strokeWidth={1.2} />
      {/* Flanking sprigs */}
      <Path d="M36 66 C28 58 24 48 26 36 M84 66 C92 58 96 48 94 36" fill="none" stroke={Palette.leafLine} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M30 52 C22 50 20 44 23 39 C30 41 32 46 30 52Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M90 52 C98 50 100 44 97 39 C90 41 88 46 90 52Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M88 30 C85 27 81 24 81 20 C81 17 85 16 88 19 C91 16 95 17 95 20 C95 24 91 27 88 30Z" fill={Palette.recordBerry} opacity={0.85} />
    </>
  );
}

function MedallionFern() {
  return (
    <>
      <Circle cx="24" cy="24" r="23" fill={Palette.meadowTint} />
      <Path d="M16 37 C20 27 25 19 33 10" fill="none" stroke={Palette.leafLine} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M20 30 C13 28 12 23 15 19 C20 20 22 25 20 30Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M24 23 C18 20 18 15 22 12 C26 14 27 19 24 23Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M24 28 C29 24 34 25 36 29 C32 33 27 33 24 28Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M28 20 C32 16 36 17 37 21 C34 24 30 24 28 20Z" fill={Palette.sage} stroke={Palette.leafLine} strokeWidth={0.9} opacity={0.75} />
    </>
  );
}

function MedallionWildflower() {
  return (
    <>
      <Circle cx="24" cy="24" r="23" fill={Palette.biscuitTint} />
      <Path d="M24 38 L24 22" fill="none" stroke={Palette.leafLine} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M24 33 C17 31 15 27 17 24 C21 25 24 29 24 33Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M24 31 C31 29 33 25 31 22 C27 23 24 27 24 31Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.9} />
      <Circle cx="24" cy="14" r="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={0.8} />
      <Circle cx="29" cy="18" r="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={0.8} />
      <Circle cx="27" cy="23" r="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={0.8} />
      <Circle cx="21" cy="23" r="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={0.8} />
      <Circle cx="19" cy="18" r="4" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={0.8} />
      <Circle cx="24" cy="19" r="3" fill={Palette.brass} />
    </>
  );
}

function MedallionBird() {
  return (
    <>
      <Circle cx="24" cy="24" r="23" fill={Palette.ochreWash} opacity={0.7} />
      <Path d="M12 34 L36 30" fill="none" stroke={Palette.chestnut} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M15 29 C17 21 23 16 30 17 C33 17 35 19 35 22 C35 27 30 31 22 31 Z" fill={Palette.shelfWoodLight} stroke={Palette.chestnut} strokeWidth={1.2} />
      <Path d="M22 25 C25 23 28 24 30 27 C26 29 23 28 22 25Z" fill={Palette.card} opacity={0.8} />
      <Path d="M35 20 L39 21 L35 23 Z" fill={Palette.brass} />
      <Circle cx="31" cy="20" r="1.2" fill={Palette.inkStrong} />
    </>
  );
}

function MedallionBook() {
  return (
    <>
      <Circle cx="24" cy="24" r="23" fill="#E6D9C7" />
      <Path d="M23.5 31 C19 28 14 28 11 30 L11 19 C15 17 20 18 23.5 21 Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.3} strokeLinejoin="round" />
      <Path d="M24.5 31 C29 28 34 28 37 30 L37 19 C33 17 28 18 24.5 21 Z" fill={Palette.card} stroke={Palette.chestnut} strokeWidth={1.3} strokeLinejoin="round" />
      <Line x1="24" y1="21" x2="24" y2="31" stroke={Palette.chestnut} strokeWidth={1.2} />
      <Path d="M14 23 L21 24 M27 24 L34 23" stroke={Palette.bevelStrong} strokeWidth={1} strokeLinecap="round" />
    </>
  );
}

function BotanicalGlyph({ variant, color }: { variant: GardenArtworkVariant; color?: string }) {
  const stroke = color ?? Palette.moss;
  switch (variant) {
    case 'icon-settings':
      return (
        <>
          <Circle cx="12" cy="12" r="3.2" fill="none" stroke={stroke} strokeWidth={1.7} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
            fill="none"
            stroke={stroke}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case 'icon-back':
      return (
        <Path
          d="M15 6 L9 12 L15 18"
          fill="none"
          stroke={stroke}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'icon-chevron':
      return (
        <Path
          d="M9 6 L15 12 L9 18"
          fill="none"
          stroke={stroke}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'icon-plus':
      return (
        <Path
          d="M12 5 V19 M5 12 H19"
          fill="none"
          stroke={stroke}
          strokeWidth={2}
          strokeLinecap="round"
        />
      );
    case 'icon-check':
      return (
        <Path
          d="M5 12.5 L10 17.5 L19 7"
          fill="none"
          stroke={stroke}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'icon-link':
      return (
        <Path
          d="M10 13a5 5 0 0 0 7.54.54l2.5-2.5a5 5 0 0 0-7.07-7.07l-1.42 1.42M14 11a5 5 0 0 0-7.54-.54l-2.5 2.5a5 5 0 0 0 7.07 7.07l1.42-1.42"
          fill="none"
          stroke={stroke}
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'icon-camera-flip':
      return (
        <>
          <Path d="M4 9V7a2 2 0 0 1 2-2h2l1.5-1.5h5L16 5h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M9 12a3 3 0 0 1 5.2-2l.8.8M15 12a3 3 0 0 1-5.2 2l-.8-.8" fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'icon-user':
      return (
        <>
          <Circle cx="12" cy="8.5" r="3.5" fill="none" stroke={stroke} strokeWidth={1.7} />
          <Path d="M5.5 19.5 C6.5 15.8 9 14.2 12 14.2 C15 14.2 17.5 15.8 18.5 19.5" fill="none" stroke={stroke} strokeWidth={1.7} strokeLinecap="round" />
        </>
      );
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%',
  },
});
