import { Pressable, StyleSheet, View } from 'react-native';

import type { BookshelfSummary } from '@/data/story-repository';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';

export type BookshelfPickerProps = {
  bookshelves: readonly BookshelfSummary[];
  selectedBookshelfIds: readonly string[];
  startedBookshelfId: string;
  onToggle: (bookshelfId: string) => void;
  disabled?: boolean;
};

export function BookshelfPicker({
  bookshelves,
  selectedBookshelfIds,
  startedBookshelfId,
  onToggle,
  disabled = false,
}: BookshelfPickerProps) {
  const selected = new Set(selectedBookshelfIds);

  return (
    <View style={styles.container} testID="publish-bookshelf-picker">
      <ThemedText type="subtitle" accessibilityRole="header">
        Which Bookshelves should this Story go to?
      </ThemedText>
      <ThemedText type="small" style={styles.hint}>
        The starting Bookshelf stays selected. Choose at least one Bookshelf.
      </ThemedText>
      <View style={styles.options}>
        {bookshelves.map((bookshelf) => {
          const checked = selected.has(bookshelf.id);
          const isStartedBookshelf = bookshelf.id === startedBookshelfId;
          const cannotToggle = disabled || isStartedBookshelf || (checked && selected.size <= 1);
          return (
            <Pressable
              key={bookshelf.id}
              testID={`bookshelf-checkbox-${bookshelf.id}`}
              accessibilityRole="checkbox"
              accessibilityLabel={bookshelf.name}
              accessibilityHint={isStartedBookshelf ? 'The starting Bookshelf stays selected.' : undefined}
              accessibilityState={{ checked, disabled: cannotToggle }}
              disabled={cannotToggle}
              onPress={() => onToggle(bookshelf.id)}
              style={({ pressed }) => [
                styles.option,
                checked && styles.optionSelected,
                pressed && !cannotToggle && styles.optionPressed,
                cannotToggle && !isStartedBookshelf && styles.optionDisabled,
              ]}>
              <View style={[styles.checkbox, checked && styles.checkboxSelected]}>
                {checked ? <View style={styles.checkmark} /> : null}
              </View>
              <ThemedText type="smallBold" style={styles.label}>{bookshelf.name}</ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  hint: { color: Palette.muted },
  options: { gap: SpacingScale.sm },
  option: {
    minHeight: SpacingScale.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.sm,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    backgroundColor: Palette.paper,
  },
  optionSelected: {
    borderColor: Palette.leafLine,
    backgroundColor: Palette.green,
  },
  optionPressed: { opacity: 0.75 },
  optionDisabled: { opacity: 0.72 },
  checkbox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.muted,
    borderRadius: 5,
    backgroundColor: Palette.card,
  },
  checkboxSelected: {
    borderColor: Palette.sageButton,
  },
  checkmark: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: Palette.sageButton,
  },
  label: {
    flexShrink: 1,
    fontFamily: FontFamily.bodySemiBold,
  },
});
