/** Hold in-app diagnostics until app-owned native dialogs finish dismissing. */
let active = 0;
let pending = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => { try { listener(); } catch { /* Never interrupt the native action. */ } });
export const nativeDialogIsActive = () => pending;
export function subscribeNativeDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export async function withNativeDialog<T>(action: () => Promise<T>): Promise<T> {
  active += 1;
  if (!pending) { pending = true; notify(); }
  try { return await action(); }
  finally {
    // iOS can invoke an Alert button before its dismissal animation completes.
    setTimeout(() => {
      active -= 1;
      if (active === 0) { pending = false; notify(); }
    }, 400);
  }
}
