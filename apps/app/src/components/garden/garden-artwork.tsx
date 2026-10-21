import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import type { StyleProp, ViewStyle } from 'react-native';

import { Palette } from '@/constants/theme';

export type GardenArtworkVariant = 'sprig' | 'storybook' | 'reading-nook' | 'book-cover' | 'personal-cover';

type GardenArtworkProps = {
  variant: GardenArtworkVariant;
  style?: StyleProp<ViewStyle>;
};

/** Original, decorative Watercolor Garden line art. */
export function GardenArtwork({ variant, style }: GardenArtworkProps) {
  const viewBox = variant === 'sprig' ? '0 0 150 90'
    : variant === 'storybook' ? '0 0 220 124'
      : variant === 'reading-nook' ? '0 0 320 180'
        : '0 0 64 84';

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      style={style}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none">
      {variant === 'sprig' ? <Sprig />
        : variant === 'storybook' ? <Storybook />
          : variant === 'reading-nook' ? <ReadingNook />
            : variant === 'book-cover' ? <BookCover />
              : <PersonalCover />}
    </Svg>
  );
}

function Sprig() {
  return (
    <>
      <Ellipse cx="55" cy="58" rx="45" ry="23" fill={Palette.sageWash} opacity={0.22} />
      <Ellipse cx="112" cy="28" rx="35" ry="19" fill={Palette.blushWash} opacity={0.28} />
      <Path d="M9 82 C33 69 48 57 68 46 C90 34 112 23 140 11" fill="none" stroke={Palette.leafLine} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M29 72 C15 69 11 60 15 51 C26 50 34 58 29 72Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.2} />
      <Path d="M29 71 C25 64 21 58 16 53" fill="none" stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M49 60 C37 54 35 45 41 37 C52 41 57 50 49 60Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.2} />
      <Path d="M49 59 C47 51 44 45 42 39" fill="none" stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M67 48 C57 39 58 30 66 24 C76 31 77 40 67 48Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.2} />
      <Path d="M67 47 C66 39 66 32 66 26" fill="none" stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M84 39 C87 26 95 22 104 26 C102 38 94 43 84 39Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.2} />
      <Path d="M85 39 C91 34 97 30 102 27" fill="none" stroke={Palette.leafLine} strokeWidth={0.9} />
      <Path d="M106 27 C107 15 114 10 123 13 C123 24 117 30 106 27Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.2} />
      <Path d="M107 27 C112 21 117 17 121 14" fill="none" stroke={Palette.leafLine} strokeWidth={0.9} />
      <GardenFlower x={139} y={11} size={4.1} />
      <GardenFlower x={91} y={35} size={2.6} />
    </>
  );
}

function Storybook() {
  return (
    <>
      <Ellipse cx="102" cy="76" rx="90" ry="34" fill={Palette.sageWash} opacity={0.28} />
      <Ellipse cx="145" cy="84" rx="61" ry="27" fill={Palette.blushWash} opacity={0.3} />
      <Path d="M31 95 C28 77 34 60 50 46 M189 96 C192 76 186 60 171 46" fill="none" stroke={Palette.leafLine} strokeWidth={2} strokeLinecap="round" />
      <Path d="M38 76 C22 74 17 66 20 57 C31 56 39 64 38 76Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M182 76 C198 74 203 66 200 57 C189 56 181 64 182 76Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M43 61 C31 54 31 45 38 39 C48 44 51 53 43 61Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.1} />
      <Path d="M177 61 C189 54 189 45 182 39 C172 44 169 53 177 61Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.1} />
      <GardenFlower x={31} y={87} size={3.4} />
      <GardenFlower x={189} y={87} size={3.4} />
      <Path d="M109 96 C88 81 62 82 43 91 L43 101 C67 91 88 93 109 108Z" fill={Palette.sage} stroke={Palette.leafLine} strokeWidth={1.4} />
      <Path d="M111 96 C132 81 158 82 177 91 L177 101 C153 91 132 93 111 108Z" fill={Palette.sage} stroke={Palette.leafLine} strokeWidth={1.4} />
      <Path d="M108 94 C91 79 67 78 48 86 L48 48 C72 44 93 52 108 66Z" fill={Palette.card} stroke="#ad9873" strokeWidth={1.7} strokeLinejoin="round" />
      <Path d="M112 94 C129 79 153 78 172 86 L172 48 C148 44 127 52 112 66Z" fill={Palette.card} stroke="#ad9873" strokeWidth={1.7} strokeLinejoin="round" />
      <Path d="M110 67 L110 96" fill="none" stroke="#ad9873" strokeWidth={1.5} />
      <Path d="M56 54 C73 52 87 57 101 68 M164 54 C147 52 133 57 119 68" fill="none" stroke={Palette.cardBorder} strokeWidth={1.2} />
      <Circle cx="110" cy="96" r="2.4" fill={Palette.rose} />
    </>
  );
}

function ReadingNook() {
  return (
    <>
      <Ellipse cx="153" cy="115" rx="136" ry="49" fill={Palette.butterWash} opacity={0.28} />
      <Ellipse cx="88" cy="58" rx="68" ry="45" fill={Palette.sageWash} opacity={0.31} />
      <Ellipse cx="235" cy="89" rx="65" ry="39" fill={Palette.blushWash} opacity={0.3} />

      <Rect x="31" y="24" width="76" height="82" rx="5" fill={Palette.paper} stroke="#ad9873" strokeWidth={4} />
      <Rect x="39" y="32" width="28" height="31" fill="#dce6d8" />
      <Rect x="71" y="32" width="28" height="31" fill="#cbd9ca" />
      <Rect x="39" y="67" width="28" height="30" fill="#c5d3bd" />
      <Rect x="71" y="67" width="28" height="30" fill="#dce6d8" />
      <Line x1="69" y1="32" x2="69" y2="98" stroke="#ad9873" strokeWidth={3} />
      <Line x1="39" y1="65" x2="99" y2="65" stroke="#ad9873" strokeWidth={3} />

      <Rect x="247" y="45" width="43" height="68" rx="3" fill="#c7b28d" />
      <Line x1="252" y1="62" x2="285" y2="62" stroke="#f3e8d1" strokeWidth={2.4} />
      <Line x1="252" y1="79" x2="285" y2="79" stroke="#f3e8d1" strokeWidth={2.4} />
      <Line x1="252" y1="96" x2="285" y2="96" stroke="#f3e8d1" strokeWidth={2.4} />
      <Rect x="254" y="50" width="4" height="10" rx="1" fill={Palette.rose} />
      <Rect x="264" y="50" width="4" height="10" rx="1" fill={Palette.sage} />
      <Rect x="274" y="50" width="4" height="10" rx="1" fill="#b5795d" />

      <Path d="M15 140 C17 119 26 108 38 101 M18 125 C9 118 8 110 13 104 C23 109 25 117 18 125Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.4} />
      <Path d="M27 113 C28 102 35 97 43 100 C43 110 37 115 27 113Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.4} />
      <Path d="M13 140 L13 151 M19 140 L22 151" stroke="#8a715a" strokeWidth={4} strokeLinecap="round" />

      <Path d="M118 127 C119 98 131 80 158 78 C185 76 200 96 201 127 L194 137 L125 137Z" fill={Palette.sage} stroke={Palette.leafLine} strokeWidth={1.8} />
      <Path d="M129 113 C138 103 180 103 190 113 L194 132 L125 132Z" fill={Palette.sageLight} />
      <Path d="M117 120 C106 119 101 125 101 134 L124 137 L128 126Z" fill="#869878" />
      <Path d="M193 126 L199 119 C209 120 213 127 212 136 L194 137Z" fill="#869878" />
      <Rect x="128" y="135" width="10" height="19" rx="1" fill="#826c58" />
      <Rect x="184" y="135" width="10" height="19" rx="1" fill="#826c58" />

      <Path d="M149 125 C140 117 132 117 126 120 L126 135 C135 131 142 133 149 139Z" fill={Palette.card} stroke="#ad9873" strokeWidth={1.4} />
      <Path d="M151 125 C160 117 168 117 174 120 L174 135 C165 131 158 133 151 139Z" fill={Palette.card} stroke="#ad9873" strokeWidth={1.4} />
      <Line x1="150" y1="125" x2="150" y2="138" stroke="#ad9873" strokeWidth={1.2} />
      <Path d="M145 142 C151 145 157 145 163 142" fill="none" stroke={Palette.card} strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" />

      <G opacity={0.9}>
        <Path d="M222 134 C225 120 228 110 236 102" fill="none" stroke={Palette.leafLine} strokeWidth={2} strokeLinecap="round" />
        <Path d="M230 118 C219 116 216 109 220 103 C228 105 232 111 230 118Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1.1} />
        <Path d="M233 111 C234 102 241 98 247 101 C246 109 241 113 233 111Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1.1} />
        <GardenFlower x={239} y={100} size={2.4} />
      </G>
    </>
  );
}

function BookCover() {
  return (
    <>
      <Ellipse cx="15" cy="17" rx="22" ry="17" fill={Palette.butterWash} opacity={0.66} />
      <Circle cx="49" cy="14" r="8" fill="#f2d98f" opacity={0.84} />
      <Path d="M0 50 C12 43 22 46 32 49 C44 53 54 46 64 44 L64 84 L0 84Z" fill={Palette.sageWash} opacity={0.72} />
      <Path d="M0 62 C12 54 22 56 32 60 C44 64 54 56 64 54 L64 84 L0 84Z" fill={Palette.sage} opacity={0.68} />
      <Path d="M8 39 C12 32 19 30 25 33 C23 40 16 44 8 39Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M9 39 C14 37 19 35 24 34" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M55 43 C50 36 51 30 57 27 C63 32 63 39 55 43Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={1} />
      <Path d="M55 42 C56 37 57 33 58 29" fill="none" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M5 69 C13 67 19 67 26 69 M39 73 C47 70 53 69 60 70" fill="none" stroke="#f4e8d0" strokeWidth={1.4} strokeDasharray="1 3" strokeLinecap="round" opacity={0.9} />
    </>
  );
}

function PersonalCover() {
  return (
    <>
      <Ellipse cx="21" cy="22" rx="28" ry="22" fill={Palette.card} opacity={0.42} />
      <Ellipse cx="52" cy="54" rx="23" ry="28" fill="#f4e1dc" opacity={0.58} />
      <Path d="M4 72 C7 58 10 48 16 41 M60 72 C57 59 53 51 49 44" fill="none" stroke={Palette.leafLine} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M9 58 C2 56 1 51 4 47 C10 49 13 53 9 58Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M12 51 C13 45 18 43 22 45 C21 51 17 54 12 51Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M55 60 C62 58 63 53 60 49 C54 51 51 55 55 60Z" fill={Palette.sageWash} stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M52 52 C51 46 46 44 42 46 C43 52 47 55 52 52Z" fill="#dce6d8" stroke={Palette.leafLine} strokeWidth={0.8} />
      <Path d="M32 45 C27 40 20 34 20 27 C20 20 29 18 32 25 C35 18 44 20 44 27 C44 34 37 40 32 45Z" fill={Palette.thumbPersonalInk} opacity={0.88} />
      <GardenFlower x={18} y={71} size={2.1} />
      <GardenFlower x={47} y={70} size={2.1} />
    </>
  );
}

function GardenFlower({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <>
      <Circle cx={x} cy={y - size} r={size * 0.8} fill={Palette.blushWash} />
      <Circle cx={x + size} cy={y - size * 0.15} r={size * 0.8} fill="#e9b7ac" />
      <Circle cx={x + size * 0.55} cy={y + size * 0.9} r={size * 0.8} fill={Palette.blushWash} />
      <Circle cx={x - size * 0.55} cy={y + size * 0.9} r={size * 0.8} fill="#e9b7ac" />
      <Circle cx={x - size} cy={y - size * 0.15} r={size * 0.8} fill={Palette.blushWash} />
      <Circle cx={x} cy={y} r={size * 0.5} fill="#d5ad68" />
    </>
  );
}
