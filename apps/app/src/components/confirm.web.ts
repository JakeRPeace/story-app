export async function confirmDiscard(): Promise<boolean> {
  return window.confirm('Discard this Story?');
}
