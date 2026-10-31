import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Radius } from '../design-tokens/spacing';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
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
  // The native button has no `disabled` prop, so the busy state is enforced here
  // (and by `pointerEvents: 'none'` in the busy style) rather than by the view.
  const handleApplePress = () => {
    if (!busy) void signInApple();
  };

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
            <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.close}>✕</Text>
          </Touchable>
        </View>
        {/* Scrolls so every provider stays reachable at accessibility text sizes (goodparts-2tz). */}
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={Typography.title}>Keep your rituals safe</Text>
          <Text style={[Typography.subheadline, styles.sub]}>
            Link an account so your rituals and history survive a reinstall or a new phone.
          </Text>
          {busy && <ActivityIndicator color={Colors.accent} style={styles.spinner} />}
          {/* Apple's own ASAuthorizationAppleIDButton: official logo, approved title, Apple's
              localisation. A hand-built button with the U+F8FF glyph drawn in DM Sans was neither HIG-
              nor App-Review-safe. The one deliberate exception to the Touchable primitive
              (decision 030, Outcomes). Height matches GoogleSignInButton; the colour and radius
              go through buttonStyle/cornerRadius because the view ignores them in `style`. */}
          {appleEnabled && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={Radius.sm}
              style={[styles.appleButton, busy && styles.busy]}
              onPress={handleApplePress}
              accessibilityRole="button"
              accessibilityLabel="Link your account with Apple"
              accessibilityState={{ disabled: busy, busy }}
              aria-busy={busy}
              aria-disabled={busy}
            />
          )}
          {googleEnabled && <GoogleSignInButton signIn={providerSignIn} />}
          {noProviders && (
            <Text style={[Typography.caption, styles.note]}>Sign-in isn’t available in this build yet.</Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  header: { flexDirection: 'row', justifyContent: 'flex-end', padding: 18 },
  closeButton: { width: HitTarget.min, height: HitTarget.min, alignItems: 'center', justifyContent: 'center' },
  close: { fontSize: 18, color: Colors.textTertiary },
  body: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 12, paddingBottom: 24 },
  sub: { color: Colors.textMuted, marginTop: 8, marginBottom: 28 },
  spinner: { marginBottom: 16 },
  // The native view needs an explicit width and height to appear at all; it scales its own
  // title, so the fixed height is exempt from the minHeight rule (goodparts-2tz).
  appleButton: { height: 52, width: '100%', marginBottom: 12 },
  // Same disabled treatment as the Touchable primitive (decision 030), plus no hit-testing.
  busy: { opacity: 0.45, pointerEvents: 'none' },
  note: { color: Colors.textMuted, marginTop: 8 },
});
