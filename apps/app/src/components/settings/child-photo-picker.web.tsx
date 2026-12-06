import { useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette } from '@/constants/theme';
import { prepareChildPhotoFile } from '@/lib/prepare-child-photo-file';

export function ChildPhotoPicker({
  disabled,
  onPhoto,
  onError,
}: {
  disabled?: boolean;
  onPhoto: (bytes: Uint8Array) => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function onChange() {
    const file = inputRef.current?.files?.[0];
    if (!file) return;
    try {
      const bytes = await prepareChildPhotoFile(file);
      if (bytes) onPhoto(bytes);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'This photo could not be prepared. Try another one.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose photo"
        disabled={disabled}
        onPress={() => inputRef.current?.click()}
        style={styles.button}>
        <ThemedText style={styles.label}>Choose photo</ThemedText>
      </Pressable>
      <input
        ref={inputRef}
        data-testid="child-photo-file"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose a child photo"
        onChange={() => { void onChange(); }}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: Palette.sageWash,
  },
  label: {
    fontFamily: FontFamily.bodySemiBold,
    color: Palette.greenText,
  },
});
