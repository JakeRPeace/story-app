import { StyleSheet, Text, type TextProps } from 'react-native';

import { FontFamily, Fonts, Palette, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?:
    | 'default'
    | 'hero'
    | 'title'
    | 'subtitle'
    | 'cardTitle'
    | 'tagline'
    | 'bodyMedium'
    | 'small'
    | 'smallBold'
    | 'pill'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        type === 'default' && styles.default,
        type === 'hero' && styles.hero,
        type === 'title' && styles.title,
        type === 'subtitle' && styles.subtitle,
        type === 'cardTitle' && styles.cardTitle,
        type === 'tagline' && styles.tagline,
        type === 'bodyMedium' && styles.bodyMedium,
        type === 'small' && styles.small,
        type === 'smallBold' && styles.smallBold,
        type === 'pill' && styles.pill,
        type === 'link' && styles.link,
        type === 'linkPrimary' && styles.linkPrimary,
        type === 'code' && styles.code,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  hero: {
    fontSize: 32,
    lineHeight: 39,
    letterSpacing: -0.4,
    fontFamily: FontFamily.displayMedium,
    color: Palette.leaf,
  },
  title: {
    fontSize: 27,
    lineHeight: 34,
    letterSpacing: -0.3,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  subtitle: {
    fontSize: 21,
    lineHeight: 28,
    letterSpacing: -0.2,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    fontFamily: FontFamily.bodySemiBold,
    color: Palette.inkStrong,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '400',
    fontFamily: FontFamily.body,
    color: Palette.muted,
  },
  default: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '400',
    fontFamily: FontFamily.body,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    fontFamily: FontFamily.bodyMedium,
    color: Palette.inkStrong,
  },
  small: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '400',
    fontFamily: FontFamily.body,
  },
  smallBold: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
    fontFamily: FontFamily.bodySemiBold,
  },
  pill: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.1,
    fontFamily: FontFamily.bodySemiBold,
  },
  link: {
    fontFamily: FontFamily.bodySemiBold,
    fontWeight: '600',
    lineHeight: 22,
    fontSize: 14,
  },
  linkPrimary: {
    fontFamily: FontFamily.bodySemiBold,
    fontWeight: '600',
    lineHeight: 22,
    fontSize: 14,
    color: Palette.moss,
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
  },
});
