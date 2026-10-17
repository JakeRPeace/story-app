import { StyleSheet, TouchableOpacity, View } from 'react-native';

import type { BookshelfSummary } from '@/data/story-repository';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';

export type BookshelfPickerProps = {
  bookshelves: readonly BookshelfSummary[];
  selectedBookshelfIds: readonly string[];
  reservedBookshelfId?: string;
  onToggle: (bookshelfId: string) => void;
  disabled?: boolean;
};

export function BookshelfPicker({
  bookshelves,
  selectedBookshelfIds,
  reservedBookshelfId,
  onToggle,
  disabled = false,
}: BookshelfPickerProps) {
  const hintId = 'bookshelf-picker-hint';
  const lockedHintId = 'bookshelf-picker-locked-hint';
  const selected = new Set(selectedBookshelfIds);
  if (reservedBookshelfId && bookshelves.some((bookshelf) => bookshelf.id === reservedBookshelfId)) {
    selected.add(reservedBookshelfId);
  }
  const selectedCount = bookshelves.filter((bookshelf) => selected.has(bookshelf.id)).length;

  return (
    <View style={styles.container} testID="publish-bookshelf-picker">
      <ThemedText
        type="subtitle"
        accessibilityRole="header"
        {...({ 'aria-level': 2 } as const)}>
        Which Bookshelves should this Story go to?
      </ThemedText>
      <ThemedText type="small" style={styles.hint} nativeID={hintId}>
        Choose at least one Bookshelf.
      </ThemedText>
      <View style={styles.options}>
        {bookshelves.map((bookshelf) => {
          const checked = selected.has(bookshelf.id);
          const isReserved = bookshelf.id === reservedBookshelfId;
          const isLastChecked = checked && selectedCount <= 1;
          const cannotToggle = disabled || isReserved || isLastChecked;
          const rowDescription = isReserved || isLastChecked ? `${hintId} ${lockedHintId}` : hintId;
          return (
            <TouchableOpacity
              key={bookshelf.id}
              testID={`bookshelf-checkbox-${bookshelf.id}`}
              accessibilityRole="checkbox"
              accessibilityLabel={bookshelf.name}
              accessibilityHint={isReserved ? 'This Bookshelf stays selected for this Story.' : isLastChecked ? 'At least one Bookshelf must stay selected.' : undefined}
              accessibilityState={{ checked, disabled: cannotToggle }}
              aria-checked={checked}
              aria-disabled={cannotToggle ? true : undefined}
              {...({ 'aria-describedby': rowDescription } as const)}
              {...(disabled ? { disabled: true } : {})}
              activeOpacity={1}
              onPress={() => {
                if (cannotToggle) return;
                onToggle(bookshelf.id);
              }}
              style={[
                styles.option,
                checked && styles.optionSelected,
                disabled && styles.optionDisabled,
              ]}>
              <View style={[styles.checkbox, checked && styles.checkboxSelected]}>
                {checked ? <View style={styles.checkmark} /> : null}
              </View>
              <ThemedText type="smallBold" style={styles.label}>{bookshelf.name}</ThemedText>
            </TouchableOpacity>
          );
        })}
      </View>
      {reservedBookshelfId && bookshelves.some((bookshelf) => bookshelf.id === reservedBookshelfId) ? (
        <ThemedText nativeID={lockedHintId} accessible style={styles.visuallyHidden}>
          This Bookshelf stays selected for this Story.
        </ThemedText>
      ) : selectedCount === 1 ? (
        <ThemedText nativeID={lockedHintId} accessible style={styles.visuallyHidden}>
          At least one Bookshelf must stay selected.
        </ThemedText>
      ) : null}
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
    backgroundColor: Palette.sageButton,
  },
  checkmark: {
    width: 7,
    height: 12,
    marginBottom: 3,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: Palette.card,
    transform: [{ rotate: '45deg' }],
  },
  visuallyHidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    opacity: 0,
  },
  label: {
    flexShrink: 1,
    fontFamily: FontFamily.bodySemiBold,
  },
});
