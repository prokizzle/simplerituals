import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, View, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FeedScreen } from './src/components/FeedScreen';
import { OnboardingView } from './src/components/OnboardingView';
import { StartupErrorView } from './src/components/StartupErrorView';
import { RevenueCatProvider } from './src/revenuecat/provider';
import { useRitualStore } from './src/store/ritualStore';
import { refreshOnForeground } from './src/store/foregroundRefresh';
import { isOnboardingComplete } from './src/utils/onboardingStorage';
import { useAccountResetRecovery } from './src/account/useAccountResetRecovery';
import { ReminderSync } from './src/notifications/ReminderSync';
import * as Sentry from '@sentry/react-native';
import { reportHandledError } from './src/utils/reportHandledError';
import {
  SENTRY_SAMPLE_RATES,
  beforeBreadcrumb,
  beforeSendEvent,
  beforeSendLog,
  beforeSendTransactionEvent,
  buildSentryIntegrations,
} from './src/observability/sentry';
import { testLabTags, type AndroidBuildConstants } from './src/observability/testLabDevice';
import { useOTAUpdates } from './src/hooks/useOTAUpdates';
import { useAppUsageTelemetry } from './src/analytics/useAppUsageTelemetry';
import { refreshThenSnapshot, useDailySnapshotTelemetry } from './src/analytics/useDailySnapshotTelemetry';
import { UpdateBanner } from './src/components/UpdateBanner';
import { UpdateBannerInsetScope } from './src/components/UpdateBannerInsetScope';

SplashScreen.preventAutoHideAsync().catch((e) => console.warn('preventAutoHideAsync failed', e));

// Crash/error reporting self-disables when no DSN is configured (same pattern as
// RevenueCat) — set EXPO_PUBLIC_SENTRY_DSN in a build to turn it on.
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    enableLogs: true,
    // Traces at 5%, profiling off, replay off in both modes (SIM-237); SENTRY_SAMPLE_RATES says why.
    ...SENTRY_SAMPLE_RATES,
    // A ritual's name is private: never attach a screenshot or the view hierarchy to an event.
    attachScreenshot: false,
    attachViewHierarchy: false,
    sendDefaultPii: false,
    integrations: (defaults) => buildSentryIntegrations(defaults),
    // Every breadcrumb, event and transaction is scrubbed of content first (SIM-237): ritual names,
    // notes, Firestore document paths and fields, PostgREST `details` and `hint`, and any key on the
    // denylist in src/observability/sentryScrub.ts.
    beforeBreadcrumb,
    beforeSend(event) {
      return beforeSendEvent(event);
    },
    beforeSendLog,
    // Transactions skip beforeSend; at a 5% trace rate some are sent, so they are scrubbed too.
    beforeSendTransaction(event) {
      return beforeSendTransactionEvent(event);
    },
  });
  // Google Play's pre-launch devices are tagged, not dropped (GOO-1112): alert rules leave out
  // `test_lab:true`. Scope tags are synced to the native SDK, so native crash reports carry them too.
  Sentry.setTags(testLabTags(Platform.OS, Platform.constants as AndroidBuildConstants));
}

function App() {
  const [fontsLoaded, fontError] = useFonts({
    'DMSerifDisplay-Regular': require('./assets/fonts/DMSerifDisplay-400.ttf'),
    'DMSans-Regular': require('./assets/fonts/DMSans-400.ttf'),
    'DMSans-Medium': require('./assets/fonts/DMSans-500.ttf'),
    'DMSans-Bold': require('./assets/fonts/DMSans-700.ttf'),
  });

  const initialize = useRitualStore((s) => s.initialize);
  const isLoading = useRitualStore((s) => s.isLoading);
  const startupError = useRitualStore((s) => s.error);
  // null = flag not yet read; avoids flashing onboarding to returning users.
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null);

  // Fetches an OTA update in the background on launch and on each foreground.
  // Nothing reloads on its own — the banner offers it. See ADR 025.
  const { updateReady, reloadNow, dismiss } = useOTAUpdates();
  // The anonymous usage funnel: app opens and reminder taps (decision 035). Off without a key.
  useAppUsageTelemetry();
  // One count of the library a day, from the first open, onboarding included (decision 035).
  useDailySnapshotTelemetry();

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    isOnboardingComplete().then((done) => setShowOnboarding(!done));
  }, []);

  // SIM-246: an account deletion returns the app to first run, with a fresh anonymous account.
  useAccountResetRecovery({ initialize, showOnboarding: () => setShowOnboarding(true) });

  // A backgrounded app can be resumed on a later day with yesterday's per-day
  // `done` overlay still in memory. Drop it on foreground, and reload today's
  // completions so the fresh day starts from the server's record. A failed
  // reload un-stamps the day so the next foreground tries again — see
  // refreshAfterRollover. On the same day, re-read today's completions so one
  // made on another device shows here (SIM-238) — see refreshOnForeground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      // The day's snapshot reads the library this refresh reloads, never the one from before it.
      void refreshThenSnapshot(refreshOnForeground);
    });
    return () => subscription.remove();
  }, []);

  // Reported from an effect rather than the render body: `fontError` stays set
  // for the life of the mount, so reporting inline would fire on every render.
  useEffect(() => {
    if (fontError) reportHandledError('Font loading failed', fontError);
  }, [fontError]);

  const onLayout = useCallback(async () => {
    if (fontsLoaded || fontError) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <RevenueCatProvider>
      {/* Inside the provider so the launch sync can see entitlement. */}
      <ReminderSync />
      <SafeAreaProvider>
        <View style={styles.root} onLayout={onLayout}>
          <StatusBar style="dark" />
          {/* Above the content, below the status bar. The editor is a pageSheet
              Modal, so this is unreachable while someone is typing a ritual
              name — the reload can't land mid-edit. */}
          {updateReady && <UpdateBanner onReload={reloadNow} onDismiss={dismiss} />}
          <UpdateBannerInsetScope active={updateReady}>
            {startupError ? (
              <StartupErrorView onRetry={() => { void initialize(); }} />
            ) : showOnboarding === null || isLoading ? (
              /* Onboarding waits on initialize() as well as the flag read. It sets
                 `uid` before its completion and ritual reads finish, and
                 finishSetup() skips initialize() once a uid exists — so rendering
                 onboarding inside that window let hasRestoredLibrary() call a
                 populated account empty, and let the in-flight load land on top of
                 the starter pack it had just written. `isLoading` starts true, so
                 this gate is closed from the first frame. */
              <View style={styles.loading} />
            ) : showOnboarding ? (
              <OnboardingView onComplete={() => setShowOnboarding(false)} />
            ) : (
              <FeedScreen />
            )}
          </UpdateBannerInsetScope>
        </View>
      </SafeAreaProvider>
    </RevenueCatProvider>
  );
}

// Sentry.wrap is a no-op until Sentry.init runs (i.e. when a DSN is set).
export default Sentry.wrap(App);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loading: {
    flex: 1,
    backgroundColor: '#EFEAE2',
  },
});
