import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Radius } from '../design-tokens/spacing';
import { Typography } from '../design-tokens/typography';
import { isGoogleConfigured } from '../auth/googleConfig';
import { useAccountSignIn } from '../auth/useAccountSignIn';
import { useSupabaseBackend } from '../backend/flags';
import { isLinkingEnabled } from '../supabase/linkingConfig';
import { GoogleSignInButton } from './GoogleSignInButton';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';

interface SignInSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Fires when the credential restored a pre-existing account (returning user). */
  onAccountRestored?: () => void;
}

export function SignInSheet({ visible, onClose, onAccountRestored }: SignInSheetProps) {
  const { appleAvailable, busy, signInApple, providerSignIn } = useAccountSignIn(
    onClose,
    onAccountRestored,
  );
  const reducedMotion = useReducedMotion();
  // Button-level self-disable: under the Supabase flag, Manual Linking is a
  // dashboard toggle the client can't read — until isLinkingEnabled is set, the
  // link path would error on tap, so hide the providers entirely. Flag off ⇒
  // linkingActive true ⇒ no behavior change (matches the isGoogleConfigured gate).
  const linkingActive = !useSupabaseBackend || isLinkingEnabled;
  const appleEnabled = appleAvailable && linkingActive;
  const googleEnabled = isGoogleConfigured && linkingActive;
  const noProviders = !appleEnabled && !googleEnabled;

  return (
    <Modal
      visible={visible}
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Touchable
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          accessibilityState={{}}>
            <Text style={styles.close}>✕</Text>
          </Touchable>
        </View>
        <View style={styles.body}>
          <Text style={Typography.title}>Keep your rituals safe</Text>
          <Text style={[Typography.subheadline, styles.sub]}>
            Link an account so your rituals and history survive a reinstall or a new phone.
          </Text>
          {busy && <ActivityIndicator color={Colors.accent} style={styles.spinner} />}
          {appleEnabled && (
            <Touchable
              style={[styles.btn, styles.apple]}
              onPress={signInApple}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Link your account with Apple"
              accessibilityState={{ disabled: busy, busy }}
              aria-busy={busy}
            >
              <Text style={styles.appleText}> Continue with Apple</Text>
            </Touchable>
          )}
          {googleEnabled && <GoogleSignInButton signIn={providerSignIn} />}
          {noProviders && (
            <Text style={[Typography.caption, styles.note]}>Sign-in isn’t available in this build yet.</Text>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  header: { flexDirection: 'row', justifyContent: 'flex-end', padding: 18 },
  closeButton: { width: HitTarget.min, height: HitTarget.min, alignItems: 'center', justifyContent: 'center' },
  close: { fontSize: 18, color: Colors.textTertiary },
  body: { flex: 1, paddingHorizontal: 28, paddingTop: 12 },
  sub: { color: Colors.textMuted, marginTop: 8, marginBottom: 28 },
  spinner: { marginBottom: 16 },
  btn: { height: 52, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  apple: { backgroundColor: '#000' },
  appleText: { color: '#fff', fontFamily: Typography.bodyMedium.fontFamily, fontSize: 16, fontWeight: '600' },
  note: { color: Colors.textMuted, marginTop: 8 },
});
