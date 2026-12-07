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
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -0.3,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  title: {
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.2,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  subtitle: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.1,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  cardTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: FontFamily.displaySemiBold,
    color: Palette.leaf,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 24,
    fontFamily: FontFamily.bodyItalic,
    color: Palette.muted,
  },
  default: {
    fontSize: 16,
    lineHeight: 25,
    fontFamily: FontFamily.body,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FontFamily.bodyMedium,
    color: Palette.inkStrong,
  },
  small: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: FontFamily.body,
  },
  smallBold: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: FontFamily.bodySemiBold,
  },
  pill: {
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 0.2,
    fontFamily: FontFamily.bodySemiBold,
  },
  link: {
    fontFamily: FontFamily.bodySemiBold,
    lineHeight: 24,
    fontSize: 14,
  },
  linkPrimary: {
    fontFamily: FontFamily.bodySemiBold,
    lineHeight: 24,
    fontSize: 14,
    color: Palette.moss,
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
  },
});
