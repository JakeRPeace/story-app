import type { ComponentType } from 'react';

// Local-demo login is opt-in only (`EXPO_PUBLIC_AUTH_PROVIDER=local`) for local e2e/demo runs.
// Keep the gate here (single require site) so Metro strips the panel from real auth builds
// (verified by check:dev-login).
export const DevLoginPanel: ComponentType | null =
  process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local'
    ? (require('./dev-login-panel') as typeof import('./dev-login-panel')).DevLoginPanel
    : null;
