import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BookshelfMaxWidth, FontFamily, Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';

export type ReadersAccess = 'loading' | 'parent' | 'restricted';
export type ReaderActionVariant = 'primary' | 'secondary' | 'outline' | 'destructive' | 'tertiary';

export function ReadersPage({ children }: { children: ReactNode }) {
  return (
    <View style={styles.page}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </View>
  );
}

export function ReaderPageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.heading}>
      <ThemedText type="title" accessibilityRole="header" style={styles.title}>{title}</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.subtitle}>{subtitle}</ThemedText>
    </View>
  );
}

export function ReaderSectionHeading({ children }: { children: ReactNode }) {
  return <ThemedText type="subtitle" accessibilityRole="header" style={styles.sectionHeading}>{children}</ThemedText>;
}

export function ReaderCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ReaderNotice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' }) {
  return (
    <View style={[styles.notice, tone === 'error' && styles.errorNotice]}>
      <ThemedText accessibilityLiveRegion="polite" style={[styles.noticeText, tone === 'error' && styles.errorText]}>
        {children}
      </ThemedText>
    </View>
  );
}

export function ReaderActionButton({
  label,
  onPress,
  variant = 'secondary',
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  busy = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: ReaderActionVariant;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}) {
  const variantStyle = variant === 'primary'
    ? styles.primaryButton
    : variant === 'secondary'
      ? styles.secondaryButton
      : variant === 'destructive'
        ? styles.destructiveButton
        : variant === 'tertiary'
          ? styles.tertiaryButton
          : styles.outlineButton;
  const labelStyle = variant === 'primary'
    ? styles.primaryButtonLabel
    : variant === 'destructive'
      ? styles.destructiveButtonLabel
      : variant === 'tertiary'
        ? styles.tertiaryButtonLabel
        : styles.secondaryButtonLabel;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy }}
      aria-disabled={disabled}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.button, variantStyle, pressed && !disabled && styles.buttonPressed, disabled && styles.buttonDisabled]}>
      <ThemedText type="smallBold" style={[styles.buttonLabel, labelStyle]}>{label}</ThemedText>
    </Pressable>
  );
}

export function ReadersUnavailableScreen({ onBack }: { onBack: () => void }) {
  return (
    <ReadersPage>
      <ReaderCard>
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.cardTitle}>
          Readers aren’t available yet.
        </ThemedText>
        <ReaderActionButton label="Back" variant="outline" onPress={onBack} />
      </ReaderCard>
    </ReadersPage>
  );
}

export function ReaderAccessMessage({ access, onBack }: { access: ReadersAccess; onBack: () => void }) {
  const message = access === 'loading'
    ? 'Checking who can manage Readers for this Bookshelf…'
    : 'Only the Parent for this Bookshelf can view Readers or invitation options.';

  return (
    <ReaderCard>
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.cardTitle}>
        {access === 'loading' ? 'Just a moment' : 'For Parents'}
      </ThemedText>
      <ThemedText>{message}</ThemedText>
      {access !== 'loading' && (
        <ReaderActionButton label="Back to Bookshelf" variant="outline" onPress={onBack} />
      )}
    </ReaderCard>
  );
}

export const readersUiStyles = StyleSheet.create({
  section: { gap: SpacingScale.cardGap },
  cardContent: { gap: SpacingScale.sm },
  cardTitle: { color: Palette.leaf },
  readerName: { color: Palette.inkStrong, fontFamily: FontFamily.bodySemiBold, fontSize: 16, lineHeight: 22 },
  readerEmail: { color: Palette.muted, fontSize: 13.5, lineHeight: 20 },
  statusRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SpacingScale.md },
  statusPill: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    backgroundColor: Palette.meadowTint,
  },
  statusPillText: { color: Palette.meadowInk, fontSize: 13, lineHeight: 17, fontFamily: FontFamily.bodySemiBold },
  pendingPill: { backgroundColor: Palette.biscuitTint, borderWidth: 1, borderColor: Palette.bevelEdge },
  pendingPillText: { color: Palette.chestnut },
  expiredPill: { backgroundColor: Palette.errorTint, borderWidth: 1, borderColor: Palette.errorRule },
  expiredPillText: { color: Palette.errorInk },
  removedPill: { backgroundColor: Palette.errorTint, borderWidth: 1, borderColor: Palette.errorRule },
  removedPillText: { color: Palette.errorInk },
  removedReaderName: { color: Palette.muted, fontFamily: FontFamily.bodySemiBold },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SpacingScale.sm },
  previewCard: { backgroundColor: Palette.meadowTint, borderColor: Palette.sageWash },
  fieldGroup: { gap: SpacingScale.xs },
  fieldLabel: { color: Palette.inkStrong, fontFamily: FontFamily.bodySemiBold },
  textInput: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  textInputInvalid: { borderColor: Palette.errorInk, borderTopColor: Palette.errorInk },
  fieldHelp: { color: Palette.muted, fontSize: 13.5, lineHeight: 20 },
  fieldError: { color: Palette.errorInk, fontFamily: FontFamily.bodySemiBold, fontSize: 14, lineHeight: 21 },
  checkboxList: { gap: SpacingScale.sm },
  checkbox: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    paddingVertical: SpacingScale.sm + 2,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    borderRadius: Radii.pill,
    backgroundColor: Palette.linenInset,
  },
  checkboxSelected: { borderColor: Palette.mossBorder, backgroundColor: Palette.meadowTint },
  checkboxBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    borderRadius: Radii.pill,
    backgroundColor: Palette.card,
  },
  checkboxBoxSelected: { borderColor: Palette.moss, backgroundColor: Palette.moss },
  checkmark: {
    width: 6,
    height: 11,
    marginBottom: 2,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: Palette.card,
    transform: [{ rotate: '45deg' }],
  },
  checkboxLabel: { flex: 1, color: Palette.inkStrong },
  previewList: { gap: SpacingScale.sm },
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.parchment },
  scroll: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingTop: SpacingScale.xl,
    paddingBottom: SpacingScale.xxxl,
  },
  content: { width: '100%', maxWidth: BookshelfMaxWidth, gap: SpacingScale.xl },
  heading: { gap: SpacingScale.xs },
  title: { color: Palette.leaf },
  subtitle: { fontSize: 15, lineHeight: 24, color: Palette.muted, fontFamily: FontFamily.bodyItalic },
  sectionHeading: { color: Palette.leaf },
  cardTitle: { color: Palette.leaf },
  card: {
    ...Tactile?.bookplateCard,
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
  },
  notice: {
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.moss,
    borderRadius: Radii.lg,
    backgroundColor: Palette.meadowTint,
  },
  errorNotice: { borderColor: Palette.errorRule, borderLeftColor: Palette.errorInk, backgroundColor: Palette.errorTint },
  noticeText: { color: Palette.meadowInk, fontFamily: FontFamily.bodyMedium, lineHeight: 23 },
  errorText: { color: Palette.errorInk },
  button: {
    minHeight: 48,
    minWidth: SpacingScale.touchTarget,
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SpacingScale.lg,
    paddingVertical: SpacingScale.md,
    borderRadius: Radii.lg,
  },
  primaryButton: { ...Tactile?.primaryButtonSurface },
  secondaryButton: {
    backgroundColor: Palette.meadowTint,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.sage,
    ...Shadows?.vellumButton,
  },
  outlineButton: { ...Tactile?.secondaryButtonSurface },
  destructiveButton: {
    backgroundColor: Palette.errorTint,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderBottomWidth: 1.5,
    borderBottomColor: '#9E6159',
    ...Shadows?.vellumButton,
  },
  tertiaryButton: { minHeight: SpacingScale.touchTarget, borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: SpacingScale.sm },
  buttonLabel: { textAlign: 'center', fontSize: 15, lineHeight: 20 },
  primaryButtonLabel: { color: Palette.card },
  secondaryButtonLabel: { color: Palette.leaf },
  destructiveButtonLabel: { color: Palette.errorInk },
  tertiaryButtonLabel: { color: Palette.muted, textDecorationLine: 'underline', fontSize: 14 },
  buttonPressed: { transform: [{ translateY: 1 }], opacity: 0.9 },
  buttonDisabled: { opacity: 0.48 },
});
