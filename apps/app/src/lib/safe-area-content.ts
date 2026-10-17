/** Keep safe-area spacing inside the scrolling content instead of its wrapper. */
export function addSafeAreaInset(basePadding: number, inset: number): number {
  return basePadding + Math.max(0, inset);
}
