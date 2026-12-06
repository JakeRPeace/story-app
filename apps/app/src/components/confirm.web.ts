export async function confirmDismissPendingCheck(): Promise<boolean> {
  return window.confirm("Dismiss this check?\nThe unsaved recording will be deleted from this phone. This can’t be undone.");
}

export async function confirmKeepRecovered(): Promise<boolean> {
  return window.confirm('Add this recording to the Bookshelf?');
}

export async function confirmDiscard(): Promise<boolean> {
  return window.confirm('Discard this Story?');
}

export async function confirmFinishStory(): Promise<boolean> {
  return window.confirm('Finish your Story?');
}

export async function confirmLeaveRecording(): Promise<boolean> {
  return window.confirm("You’re still recording\nAre you sure you want to leave?");
}

export async function confirmRecordAgain(): Promise<boolean> {
  return window.confirm('Record again? Your last take is kept until you save a new one.');
}

export async function confirmStartFresh(): Promise<boolean> {
  return window.confirm("Start fresh?\nYour older recordings stay saved in this browser, but we’ll stop trying to show them.");
}

export async function confirmRemoveReader(name: string): Promise<boolean> {
  return window.confirm(`Remove ${name}?\nThey will no longer be able to add Stories to this Bookshelf.`);
}

export async function confirmStoryRemoval(title: string, isParent: boolean, canRestore = true): Promise<boolean> {
  return window.confirm(isParent
    ? 'Remove “' + title + '” from this Bookshelf?\n' + (canRestore
      ? 'Only you, the Parent, can restore this Story to this Bookshelf within 30 days.'
      : 'This Story will be removed from this Bookshelf.')
    : 'Delete “' + title + '”?\n' + (canRestore
      ? 'This Story will be hidden everywhere and can be restored for 30 days.'
      : 'This Story will be deleted from this device.'));
}
