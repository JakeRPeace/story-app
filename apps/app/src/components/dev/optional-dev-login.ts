import type { ComponentType } from 'react';

// Local-demo login for Expo Go / local auth exports; hosted preview uses Supabase magic-link.
// Keep the gate here (single require site) so Metro can strip the panel from hosted production
// exports when `__DEV__` is false and AUTH_PROVIDER is not local (verified by check:dev-login).
export const DevLoginPanel: ComponentType | null =
  (__DEV__ || process.env.EXPO_PUBLIC_AUTH_PROVIDER === 'local')
    ? (require('./dev-login-panel') as typeof import('./dev-login-panel')).DevLoginPanel
    : null;
