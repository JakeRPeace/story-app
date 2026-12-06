/** Bridge so the stack header can clear Story-screen removal prevention before a replace. */
let releasePrevention: (() => void) | null = null;

export function setPlayerBackPreventionReleaser(releaser: (() => void) | null): void {
  releasePrevention = releaser;
}

export function releasePlayerBackPrevention(): void {
  releasePrevention?.();
}
