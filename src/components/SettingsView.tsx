import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Modal
} from 'react-native';
import { Touchable } from './Touchable';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { SectionGroup } from './settings/SectionGroup';
import { Row } from './settings/Row';
import { SettingsHeader } from './settings/SettingsHeader';
import { SettingsDaysRow } from './settings/SettingsDaysRow';
import { PremiumCard } from './settings/PremiumCard';
import { WindowReminderRows } from './settings/WindowReminderRows';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { sellsUpgrade } from '../config/windowAccess';
import { auth } from '../firebase/config';
import { hasAnySignInProvider } from '../auth/signInProviders';
import { signedInProvider } from '../auth/accountStatus';
import { PaywallView } from './PaywallView';
import { SignInSheet } from './SignInSheet';
import { GoogleReauthenticationSheet } from './GoogleReauthenticationSheet';
import { useNudgesToggle } from '../notifications/useNudgesToggle';
import { useSettingsActions } from './settings/useSettingsActions';
import { useDeleteData } from './settings/useDeleteData';
import { useSignOut } from './settings/useSignOut';
import { SIGNED_IN_COPY, SIGN_OUT_COPY } from './settings/accountCopy';
import { APP_VERSION } from '../config/links';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';
import { Radius } from '../design-tokens/spacing';
import { Elevation, Glow } from '../design-tokens/elevation';

interface SettingsViewProps {
  // Provided in single-page mode (no tab bar) to return to Today.
  onBack?: () => void;
}

export function SettingsView({ onBack }: SettingsViewProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { isPro } = useRevenueCat();
  // Only offer "Create an account" to anonymous users; a linked user tapping it
  // would hit a confusing link-failure. A build with no sign-in provider (the
  // anonymous-only Android launch) never offers it: the sheet would be empty.
  const isAnonymous = auth?.currentUser?.isAnonymous !== false;
  const canCreateAccount = isAnonymous && hasAnySignInProvider;
  // goodparts-mal: a linked user sees which account they are in and can leave it without
  // deleting it. Before this, Delete account was the only way out.
  const provider = signedInProvider(auth?.currentUser);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [signInVisible, setSignInVisible] = useState(false);
  const { nudges, loaded: nudgesLoaded, toggleNudges } = useNudgesToggle();
  const actions = useSettingsActions();
  const del = useDeleteData();
  const signOut = useSignOut();
  // Sign-out mid-deletion would drop authorisation between the deletion's sequential writes and
  // leave the account part-erased, so each action is off while the other runs (Copilot on #1335).
  // Google's reauthentication sheet counts as deletion in progress.
  const deleting = del.busy || del.googleReauthVisible;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: onBack ? 48 : 120 }} showsVerticalScrollIndicator={false}>
        <SettingsHeader onBack={onBack} />

        <View style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Text style={styles.profileInitial} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>S</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={Typography.title2}>Simple Rituals</Text>
            <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 3, fontStyle: 'italic' }]}>
              Small things, done daily.
            </Text>
          </View>
        </View>

        {canCreateAccount && (
          <Touchable
            style={styles.accountCard}
            onPress={() => setSignInVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Create an account or sign in"
            accessibilityState={{}}
          >
            <View style={{ flex: 1 }}>
              <Text style={Typography.title2}>Create an account</Text>
              <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 3 }]}>
                Save your rituals across reinstalls and devices.
              </Text>
            </View>
            <Text style={styles.accountChevron}>›</Text>
          </Touchable>
        )}

        {!isPro && isRevenueCatConfigured && sellsUpgrade() && (
          <PremiumCard onUnlock={() => setPaywallVisible(true)} />
        )}

        <SectionGroup header="Reminders">
          {/* Disabled until the saved value loads: a switch that starts false and takes a tap
              before it has read anything would act on a state it never checked (goodparts-hx1). */}
          <Row icon="bell" title="Gentle nudges" toggle={nudges} disabled={!nudgesLoaded} onToggle={toggleNudges} />
          <WindowReminderRows nudgesOn={nudges} nudgesLoaded={nudgesLoaded} />
        </SectionGroup>

        {/* Single-page mode only (onBack is set iff no tab bar): the calendar
            lives here because the Today header shows the settings gear instead.
            In tab mode the calendar returns to the Today header, so omit it. */}
        {onBack && <SettingsDaysRow />}

        {isRevenueCatConfigured && sellsUpgrade() && (
          <SectionGroup header="Purchases">
            <Row icon="rotate-ccw" title="Restore lifetime purchase" onPress={actions.restore} isLast />
          </SectionGroup>
        )}

        <SectionGroup header="About">
          <Row icon="lock" title="Privacy policy" onPress={actions.openPrivacy} />
          <Row icon="file-text" title="Terms of use" onPress={actions.openTerms} />
          <Row icon="mail" title="Contact support" onPress={actions.contactSupport} />
          <Row icon="star" title="Rate Simple Rituals" onPress={actions.rate} isLast />
        </SectionGroup>

        <SectionGroup header="Account">
          {provider && (
            <>
              <Row icon="user" title={SIGNED_IN_COPY[provider]} />
              <Row
                icon="log-out" title={signOut.busy ? SIGN_OUT_COPY.busyRow : SIGN_OUT_COPY.row}
                onPress={signOut.busy || deleting ? undefined : signOut.confirmSignOut}
              />
            </>
          )}
          <Row
            icon="trash-2" title={del.busy ? 'Deleting account…' : 'Delete account'}
            onPress={del.busy || signOut.busy ? undefined : del.confirmDelete} isLast
          />
        </SectionGroup>

        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={[Typography.title2, { color: Colors.textMuted, fontStyle: 'italic', textAlign: 'center', fontSize: 16 }]}>
            "Small things, done daily."
          </Text>
          {/* Version only. The SDK half was a hardcoded "Expo SDK 57" with no
              source of truth, so the first SDK bump would have made it silently
              wrong — and which toolchain built the app is not something a person
              reading Settings has any use for. */}
          <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 14 }]}>{`Simple Rituals v${APP_VERSION}`}</Text>
        </View>
      </ScrollView>
      <Modal
        visible={paywallVisible}
        animationType={getModalAnimationType(reducedMotion)}
        presentationStyle="fullScreen"
        onRequestClose={() => setPaywallVisible(false)}
      >
        {/* Full-screen over whatever holds Settings. In single-page mode that is a page
            sheet whose provider reports a zero top inset; inherited here, the paywall's
            header spacer would collapse and Close/Restore would sit under the status bar.
            Measure this modal's own safe area instead. */}
        <SafeAreaProvider>
          <PaywallView
            visible={paywallVisible}
            trigger="settings_card"
            headline="Unlock your full day"
            subcopy="Morning is always free. Open the afternoon and evening windows with a one-time purchase."
            features={['Afternoon window, unlocked', 'Evening window, unlocked', 'Pay once, yours to keep']}
            onDismiss={() => setPaywallVisible(false)}
          />
        </SafeAreaProvider>
      </Modal>
      <SignInSheet visible={signInVisible} onClose={() => setSignInVisible(false)} />
      {del.googleReauthVisible && (
        <GoogleReauthenticationSheet
          onToken={del.continueWithGoogle} onCancel={del.cancelGoogle} onError={del.handleGoogleError}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  profileCard: {
    ...Elevation.card,
    marginHorizontal: 18, marginBottom: 18, padding: 18, borderRadius: Radius.lg,
    backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', gap: 14,
    borderWidth: 0.5, borderColor: Colors.hairline,
  },
  profileAvatar: {
    ...Glow.button,
    width: 52, height: 52, borderRadius: Radius.pill, backgroundColor: `#1f3320`, alignItems: 'center', justifyContent: 'center',
  },
  profileInitial: { fontFamily: Typography.count.fontFamily, fontSize: 22, color: '#fff' },
  accountCard: {
    marginHorizontal: 18, marginBottom: 18, padding: 18, borderRadius: Radius.lg,
    backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', gap: 14,
    borderWidth: 0.5, borderColor: Colors.hairline,
  },
  accountChevron: { fontSize: 22, color: Colors.textMuted, fontFamily: Typography.count.fontFamily },
});
