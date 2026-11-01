import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { useGoogleIdToken } from '../auth/useGoogleSignIn';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';
import { Radius } from '../design-tokens/spacing';

interface GoogleReauthenticationSheetProps {
  onToken: (idToken: string) => void;
  onCancel: () => void;
  onError: (error: unknown) => void;
}

export function GoogleReauthenticationSheet({
  onToken,
  onCancel,
  onError,
}: GoogleReauthenticationSheetProps) {
  const { promptGoogle, ready } = useGoogleIdToken(onToken, onError);
  const reducedMotion = useReducedMotion();
  return (
    <Modal
      visible
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
    >
      <SafeAreaView style={styles.root}>
        {/* Scrolls at the largest text sizes, so the buttons never fall off the sheet (goodparts-2tz). */}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
          <Text style={Typography.title}>Confirm it’s you</Text>
          <Text style={[Typography.subheadline, styles.copy]}>
            Sign in with Google again before permanently deleting your account.
          </Text>
          <Touchable
            style={styles.google}
            onPress={promptGoogle}
            disabled={!ready}
            accessibilityRole="button"
            accessibilityLabel="Sign in with Google to confirm account deletion"
            accessibilityState={{ disabled: !ready }}
            accessibilityHint={ready ? undefined : 'Google sign-in is still getting ready'}
          >
            <Text style={styles.googleText}>Continue with Google</Text>
          </Touchable>
          <Touchable
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel and keep your account"
          accessibilityState={{}}>
            <Text style={styles.cancel}>Cancel</Text>
          </Touchable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface },
  scroll: { flex: 1 },
  body: { flexGrow: 1, padding: 28, justifyContent: 'center' },
  copy: { color: Colors.textMuted, marginTop: 8, marginBottom: 28 },
  google: {
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(30,30,30,0.18)',
  },
  googleText: { color: '#1A1A1A', fontFamily: Typography.bodyMedium.fontFamily, fontWeight: '600', textAlign: 'center' },
  cancel: { color: Colors.textSecondary, textAlign: 'center', padding: 18 },
});
