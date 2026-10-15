export async function confirmDiscard(): Promise<boolean> {
  return window.confirm('Discard this Story?');
}

export async function confirmRecordAgain(): Promise<boolean> {
  return window.confirm('Record again? Your last take is kept until you save a new one.');
}

export async function confirmStartFresh(): Promise<boolean> {
  return window.confirm("Start fresh?\nYour older Stories stay saved, but we'll stop trying to show them.");
}
