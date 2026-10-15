export async function confirmDismissPendingCheck(): Promise<boolean> {
  return window.confirm("Dismiss this check?\nThe unsaved recording will be deleted from this phone. This can't be undone.");
}

export async function confirmKeepRecovered(): Promise<boolean> {
  return window.confirm('Add this recording to the Bookshelf?');
}

export async function confirmDiscard(): Promise<boolean> {
  return window.confirm('Discard this Story?');
}

export async function confirmRecordAgain(): Promise<boolean> {
  return window.confirm('Record again? Your last take is kept until you save a new one.');
}

export async function confirmStartFresh(): Promise<boolean> {
  return window.confirm("Start fresh?\nYour older recordings stay saved in this browser, but we'll stop trying to show them.");
}
