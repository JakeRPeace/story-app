import { useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { nativeDialogIsActive, subscribeNativeDialog } from '@/data/native-dialog-state';
import { dismissVisibleFailure, getVisibleFailures, subscribeVisibleFailures } from '@/data/visible-failures';

export function VisibleFailures() {
  const failures = useSyncExternalStore(subscribeVisibleFailures, getVisibleFailures, getVisibleFailures);
  const dialogActive = useSyncExternalStore(subscribeNativeDialog, nativeDialogIsActive, () => false);
  const failure = failures[0];
  return <Modal visible={!!failure && !dialogActive} transparent animationType="fade" onRequestClose={() => { if (failure) dismissVisibleFailure(failure.id); }}>
    {failure && <View style={styles.backdrop}><View style={styles.card} accessibilityViewIsModal>
      <ScrollView><Text accessibilityRole="header" style={styles.title}>Something went wrong</Text>
        <Text style={styles.text}>{failure.message}</Text>
        <Text style={styles.detail}>Source: {failure.source}{failure.phase ? `\nOperation: ${failure.phase}` : ''}{failure.code ? `\nCode: ${failure.code}` : ''}{failure.status ? `\nHTTP status: ${failure.status}` : ''}{failure.count > 1 ? `\nOccurrences: ${failure.count}` : ''}{failures.length > 1 ? `\nOther errors waiting: ${failures.length - 1}` : ''}</Text>
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss error" onPress={() => dismissVisibleFailure(failure.id)} style={styles.button}><Text style={styles.buttonText}>Dismiss</Text></Pressable>
    </View></View>}
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#F3EADB', borderRadius: 16, padding: 24, maxHeight: '80%' },
  title: { color: '#1D2C3C', fontSize: 22, fontWeight: '700', marginBottom: 12 },
  text: { color: '#1D2C3C', fontSize: 16, lineHeight: 23 },
  detail: { color: '#1D2C3C', fontSize: 14, lineHeight: 22, marginTop: 16 },
  button: { backgroundColor: '#1D2C3C', borderRadius: 8, padding: 14, marginTop: 16, alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
