import { useState, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, SpacingScale, Tactile } from '@/constants/theme';

export type InsetFieldProps = TextInputProps & {
  inputRef?: Ref<TextInputInstance>;
  label?: string;
  helper?: string;
  counter?: string;
  counterTestID?: string;
  counterAccessibilityLabel?: string;
};

/**
 * Recessed parchment text input well (docs/design/design-blueprint.md).
 * Shifts to a 2px moss focus ring when active.
 */
export function InsetField({
  inputRef,
  label,
  helper,
  counter,
  counterTestID,
  counterAccessibilityLabel,
  style,
  onFocus,
  onBlur,
  ...inputProps
}: InsetFieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.group}>
      {label ? <ThemedText type="bodyMedium" style={styles.label}>{label}</ThemedText> : null}
      {helper ? <ThemedText type="small" themeColor="textSecondary">{helper}</ThemedText> : null}
      <TextInput
        ref={inputRef}
        placeholderTextColor={Palette.muted}
        selectionColor={Palette.moss}
        {...inputProps}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          inputProps.multiline && styles.multiline,
          focused && styles.focused,
          style,
        ]}
      />
      {counter ? (
        <ThemedText
          testID={counterTestID}
          type="small"
          themeColor="textSecondary"
          style={styles.counter}
          accessibilityLiveRegion="polite"
          accessibilityLabel={counterAccessibilityLabel}>
          {counter}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: SpacingScale.xs,
  },
  label: {
    fontFamily: FontFamily.bodyMedium,
    fontWeight: '500',
    fontSize: 14,
    lineHeight: 20,
    color: Palette.ink,
  },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 15.5,
    lineHeight: 22,
  },
  multiline: {
    minHeight: 108,
    textAlignVertical: 'top',
    paddingTop: SpacingScale.md,
  },
  focused: {
    borderColor: Palette.moss,
    borderTopColor: Palette.moss,
    borderWidth: 1.5,
    backgroundColor: Palette.card,
  },
  counter: {
    textAlign: 'right',
  },
});
