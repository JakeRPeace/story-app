import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';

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
  section: { gap: SpacingScale.md },
  cardContent: { gap: SpacingScale.sm },
  cardTitle: { color: Palette.leaf },
  readerName: { color: Palette.inkStrong, fontFamily: FontFamily.bodySemiBold },
  readerEmail: { color: Palette.muted, fontSize: 14, lineHeight: 21 },
  statusRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SpacingScale.md },
  statusPill: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs,
    borderRadius: Radii.pill,
    backgroundColor: Palette.green,
  },
  statusPillText: { color: Palette.greenText, fontSize: 13, lineHeight: 20, fontFamily: FontFamily.bodySemiBold },
  pendingPill: { backgroundColor: Palette.paper, borderWidth: 1, borderColor: Palette.cardBorder },
  pendingPillText: { color: Palette.ink },
  expiredPill: { backgroundColor: Palette.notice, borderWidth: 1, borderColor: Palette.rose },
  expiredPillText: { color: Palette.error },
  removedPill: { backgroundColor: Palette.notice, borderWidth: 1, borderColor: Palette.rose },
  removedPillText: { color: Palette.error },
  removedReaderName: { color: Palette.muted, fontFamily: FontFamily.bodySemiBold },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SpacingScale.sm },
  previewCard: { backgroundColor: Palette.green, borderColor: Palette.leafLine },
  fieldGroup: { gap: SpacingScale.xs },
  fieldLabel: { color: Palette.inkStrong },
  textInput: {
    minHeight: 52,
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.sm,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    backgroundColor: Palette.paper,
    color: Palette.ink,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  textInputInvalid: { borderColor: Palette.error },
  fieldHelp: { color: Palette.muted, fontSize: 13, lineHeight: 20 },
  fieldError: { color: Palette.error, fontFamily: FontFamily.bodySemiBold, fontSize: 14, lineHeight: 21 },
  checkboxList: { gap: SpacingScale.sm },
  checkbox: {
    minHeight: SpacingScale.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.sm,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    backgroundColor: Palette.card,
  },
  checkboxSelected: { borderColor: Palette.leafLine, backgroundColor: Palette.green },
  checkboxBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.muted,
    borderRadius: 5,
    backgroundColor: Palette.paper,
  },
  checkboxBoxSelected: { borderColor: Palette.sageButton, backgroundColor: Palette.sageButton },
  checkmark: {
    width: 7,
    height: 12,
    marginBottom: 3,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: Palette.white,
    transform: [{ rotate: '45deg' }],
  },
  checkboxLabel: { flex: 1, color: Palette.inkStrong },
  previewList: { gap: SpacingScale.sm },
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.page },
  scroll: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingTop: SpacingScale.xxl,
    paddingBottom: SpacingScale.xxxl,
  },
  content: { width: '100%', maxWidth: 600, gap: SpacingScale.xl },
  heading: { gap: SpacingScale.sm },
  title: { color: Palette.leaf },
  subtitle: { fontSize: 16, lineHeight: 25, color: Palette.muted },
  sectionHeading: { color: Palette.leaf },
  cardTitle: { color: Palette.leaf },
  card: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.xl,
    backgroundColor: Palette.card,
    ...Shadows.tab,
  },
  notice: {
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.leafLine,
    borderRadius: Radii.lg,
    backgroundColor: Palette.green,
  },
  errorNotice: { borderColor: Palette.rose, backgroundColor: Palette.notice },
  noticeText: { color: Palette.greenText, fontFamily: FontFamily.bodyMedium, lineHeight: 24 },
  errorText: { color: Palette.error },
  button: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SpacingScale.lg,
    paddingVertical: SpacingScale.sm,
    borderWidth: 1,
    borderRadius: Radii.md,
  },
  primaryButton: { borderColor: Palette.sageButton, backgroundColor: Palette.sageButton, ...Shadows.button },
  secondaryButton: { borderColor: Palette.leafLine, backgroundColor: Palette.green },
  outlineButton: { borderColor: Palette.cardBorder, backgroundColor: Palette.card },
  destructiveButton: { borderColor: Palette.rose, backgroundColor: Palette.notice },
  tertiaryButton: { borderColor: 'transparent', backgroundColor: 'transparent' },
  buttonLabel: { textAlign: 'center' },
  primaryButtonLabel: { color: Palette.white },
  secondaryButtonLabel: { color: Palette.greenText },
  destructiveButtonLabel: { color: Palette.error },
  tertiaryButtonLabel: { color: Palette.greenText, textDecorationLine: 'underline' },
  buttonPressed: { opacity: 0.74 },
  buttonDisabled: { opacity: 0.5 },
});
