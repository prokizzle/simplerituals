import React from 'react';
import {
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Typography } from '../design-tokens/typography';
import { useGoogleSignIn } from '../auth/useGoogleSignIn';
import type { ProviderSignIn } from '../auth/useAccountSignIn';
import { Radius } from '../design-tokens/spacing';

interface GoogleSignInButtonProps {
  signIn: ProviderSignIn;
}

/**
 * Google sign-in button. Owns the expo-auth-session hook so it mounts ONLY when
 * the caller has confirmed Google is configured: useIdTokenAuthRequest throws
 * during render when the platform client id is unset, so isolating the hook here
 * keeps it from ever running in a build that hasn't set EXPO_PUBLIC_GOOGLE_*
 * (the self-disable contract — see AGENTS.md).
 */
export function GoogleSignInButton({ signIn }: GoogleSignInButtonProps) {
  const { promptGoogle, ready } = useGoogleSignIn(signIn.onOutcome, signIn.onError);
  const onPress = () => {
    signIn.begin();
    promptGoogle();
  };
  // Two different reasons for an inert button, announced apart: a sign-in is
  // already in flight (busy), or the OAuth request has not been built yet
  // (!ready) — the latter is silent otherwise, so it carries a hint.
  const disabled = signIn.busy || !ready;
  return (
    <Touchable
      style={[styles.btn, styles.google]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Link your account with Google"
      accessibilityState={{ disabled, busy: signIn.busy }}
      aria-busy={signIn.busy}
      accessibilityHint={ready ? undefined : 'Google sign-in is still getting ready'}
    >
      <Text style={styles.googleText}>Continue with Google</Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 52, paddingVertical: 14, paddingHorizontal: 16, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  google: { backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(30,30,30,0.18)' },
  googleText: { color: '#1A1A1A', fontFamily: Typography.bodyMedium.fontFamily, fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
