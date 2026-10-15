export async function confirmDiscard(): Promise<boolean> {
  return window.confirm('Discard this Story?');
}

export async function confirmRecordAgain(): Promise<boolean> {
  return window.confirm('Record again? Your last take is kept until you save a new one.');
}
