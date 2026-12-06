// Local-demo login for fixture auth (Expo Go + local auth exports). Preview/hosted uses
// Supabase magic-link (PreviewAccountAccess); check:dev-login asserts hosted builds strip it.
import { Pressable, StyleSheet } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { devIdentities } from '@/auth/dev-identities';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing, SpacingScale } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const DEV_LOGIN_SENTINEL = 'familystory-dev-login-sentinel';

export function DevLoginPanel() {
  const { session, signIn, signOut } = useAuth();
  const theme = useTheme();

  return (
    <ThemedView testID={DEV_LOGIN_SENTINEL} type="backgroundElement" style={styles.panel}>
      {devIdentities.map((identity) => (
        <Pressable
          key={identity.id}
          accessibilityRole="button"
          accessibilityLabel={`Sign in as demo ${identity.role === 'reader' ? 'Reader' : 'Parent'}`}
          testID={`dev-login-${identity.role}`}
          onPress={() => signIn(identity)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.background },
          ]}>
          <ThemedText>{`Sign in as demo ${identity.role === 'reader' ? 'Reader' : 'Parent'}`}</ThemedText>
        </Pressable>
      ))}
      {session && (
        <>
          <ThemedText>
            Signed in as {session.identity.displayName} ({session.identity.role})
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={signOut}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: pressed ? theme.backgroundSelected : theme.background },
            ]}>
            <ThemedText>Sign out</ThemedText>
          </Pressable>
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  panel: {
    padding: Spacing.three,
    gap: Spacing.two,
    borderRadius: Radii.sm,
  },
  button: {
    minHeight: SpacingScale.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.sm,
  },
});
