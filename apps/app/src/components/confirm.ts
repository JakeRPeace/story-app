import { withNativeDialog } from '@/data/native-dialog-state';
import { Alert } from 'react-native';

export function confirmDismissPendingCheck(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Dismiss this check?', "The unsaved recording will be deleted from this phone. This can’t be undone.", [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Dismiss', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmKeepRecovered(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Add this recording to the Bookshelf?', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Add', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmDiscard(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Discard this Story?', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Discard', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmFinishStory(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Finish your Story?', undefined, [
      { text: 'Keep Recording', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Finish Story', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmLeaveRecording(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert("You’re still recording", 'Are you sure you want to leave?', [
      { text: 'Keep Recording', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Leave Recording', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmRecordAgain(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Record again?', 'Your last take is kept until you save a new one.', [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Record Again', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmStartFresh(): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert('Start fresh?', "Your older recordings stay saved on this phone, but we’ll stop trying to show them.", [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Start fresh', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmRemoveReader(name: string): Promise<boolean> {
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert(`Remove ${name}?`, 'They will no longer be able to add Stories to this Bookshelf.', [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Remove', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}

export function confirmStoryRemoval(title: string, isParent: boolean, canRestore = true): Promise<boolean> {
  const heading = isParent ? 'Remove “' + title + '” from this Bookshelf?' : 'Delete “' + title + '”?';
  const detail = isParent
    ? canRestore
      ? 'Only you, the Parent, can restore this Story to this Bookshelf within 30 days.'
      : 'This Story will be removed from this Bookshelf.'
    : canRestore
      ? 'This Story will be hidden everywhere and can be restored for 30 days.'
      : 'This Story will be deleted from this device.';
  return withNativeDialog(() => new Promise((resolve) => {
    Alert.alert(heading, detail, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: isParent ? 'Remove' : 'Delete Story', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  }));
}
