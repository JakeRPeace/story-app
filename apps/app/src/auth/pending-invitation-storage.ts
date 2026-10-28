import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { PendingInvitationStorage } from '@/auth/pending-invitation';
import { sanitizeSecureStoreKey } from '@/data/secure-store-adapter';

export function getPendingInvitationStorage(): PendingInvitationStorage {
  if (Platform.OS === 'web') {
    // Magic links open in a new tab, so localStorage survives the auth round trip; sessionStorage and memory do not.
    return {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
      removeItem: (key) => window.localStorage.removeItem(key),
    };
  }

  return {
    getItem: (key) => SecureStore.getItemAsync(sanitizeSecureStoreKey(key)),
    setItem: (key, value) => SecureStore.setItemAsync(sanitizeSecureStoreKey(key), value),
    removeItem: (key) => SecureStore.deleteItemAsync(sanitizeSecureStoreKey(key)),
  };
}

