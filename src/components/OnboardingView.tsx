import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { trackOnboardingFinished, useOnboardingStepTelemetry } from '../analytics/useOnboardingStepTelemetry';
import { track } from '../analytics/analytics';
import { Touchable } from './Touchable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterUnlockedWindows } from '../notifications/scheduler';
import { ALL_WINDOWS_ON, setEnabledWindows as persistEnabledWindows } from '../notifications/prefs';
import { enableOnboardingReminders } from '../notifications/onboardingReminders';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { TimeOfDay } from '../data/rituals';
import { PACKS } from '../data/packs';
import { useRitualStore } from '../store/ritualStore';
import { markOnboardingComplete } from '../utils/onboardingStorage';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { getAvailableOnboardingPacks, isWindowUnlocked } from '../config/windowAccess';
import { isPacksEnabled } from '../config/featureFlags';
import { WelcomeScreen } from './onboarding/WelcomeScreen';
import { PackScreen } from './onboarding/PackScreen';
import { NotifyScreen } from './onboarding/NotifyScreen';
import { DoneScreen } from './onboarding/DoneScreen';
import { SignInSheet } from './SignInSheet';
import { AddRitualSheet, RitualEditorValue } from './AddRitualSheet';
import { OnboardingFooter } from './onboarding/OnboardingFooter';
import { useMeasuredHeight } from '../hooks/useMeasuredHeight';
import { ONBOARDING_WINDOWS, hasRestoredLibrary } from './onboarding/onboardingState';
import { useSubmitGuard } from './onboarding/useSubmitGuard';
import { useHeroFocusOnStepChange } from './onboarding/useHeroFocusOnStepChange';
import { buildOnboardingPreview } from './onboarding/onboardingPreview';
import { useAndroidBack } from '../hooks/useAndroidBack';

const TOTAL_STEPS = 4;

interface OnboardingViewProps {
  onComplete: () => void;
}

export function OnboardingView({ onComplete }: OnboardingViewProps) {
  // The footer floats over the screen and grows with large text, so each screen ends at its top.
  const [footerHeight, handleFooterLayout] = useMeasuredHeight();
  const [step, setStep] = useState(0);
  const heroRef = useHeroFocusOnStepChange(step);
  useOnboardingStepTelemetry(step);
  const insets = useSafeAreaInsets();
  const { isPro } = useRevenueCat();

  const [selectedPackId, setSelectedPackId] = useState('');
  const [signInVisible, setSignInVisible] = useState(false);
  const [customEditorOpen, setCustomEditorOpen] = useState(false);
  const [customRitual, setCustomRitual] = useState<RitualEditorValue | null>(null);
  // Completion writes a ritual with a freshly generated id and can switch packs, so a
  // second run duplicates rituals rather than being a no-op — and both terminal buttons
  // stay live across the notification prompt, which is seconds long.
  const submit = useSubmitGuard();

  const handleNext = () => {
    if (step < TOTAL_STEPS - 1) setStep(step + 1);
  };
  const handleBack = useCallback(() => setStep((current) => Math.max(0, current - 1)), []);
  // Android system Back mirrors the on-screen Back while there is a step to return to;
  // on the first step it falls through and leaves the app, as before. The sign-in and
  // editor sheets are Modals, so a press while one is open closes it instead.
  useAndroidBack(step > 0, handleBack);

  const handleSkip = async () => {
    if (!submit.begin()) return;
    // Every way out of onboarding saves the window set, so a finished onboarding with none is
    // known to be an install from before decision 036 (notifications/prefs.ts).
    await persistEnabledWindows({ ...ALL_WINDOWS_ON });
    await markOnboardingComplete();
    onComplete();
  };

  // Signing in with a credential that already had an account makes this a
  // returning user, not a first-run one — their library has just been merged
  // back in. Leave onboarding immediately: walking on to the pack step would
  // run switchToPack, which deletes every ritual outside the chosen pack.
  const handleAccountRestored = async () => {
    setSignInVisible(false);
    await persistEnabledWindows({ ...ALL_WINDOWS_ON });
    await markOnboardingComplete();
    onComplete();
  };

  // "Not now — open Today", shown only on the reminders step: the person declined the nudges ask.
  const handleComplete = async () => {
    if (!submit.begin()) return;
    // Sent once setup has saved: a failed write releases the buttons for a retry, and each retry
    // would otherwise count the same decline again (Sentry on #1390).
    if (await finishSetup()) track('notification_permission', { result: 'skipped' });
  };

  /** The completion write itself; true once it saved. Callers own the submit guard. */
  const finishSetup = async (): Promise<boolean> => {
    try {
      // switchToPack silently no-ops if auth isn't ready yet; ensure a uid first
      // and verify the write happened before marking onboarding complete.
      if (!useRitualStore.getState().uid) {
        await useRitualStore.getState().initialize();
      }
      if (customRitual) {
        const { name: n, time: t, tier, window } = customRitual;
        const saved = await useRitualStore.getState().addRitual({ n, sub: '', t, tier, done: false }, window);
        if (!saved) throw new Error('Custom ritual not saved');
        useRitualStore.getState().setTimeSegment(customRitual.window);
      } else if (isPacksEnabled && selectedPack && !hasRestoredLibrary()) {
        // Only apply a starter pack to an empty account. If rituals are already
        // present the store holds a returning user's restored library, and
        // switchToPack would deleteDoc every ritual outside the chosen pack.
        // The sign-in bail-out covers the common case; this guards the site
        // itself, so paths that bypass it (a merge that throws after the session
        // already switched, then a relaunch) cannot destroy the library either.
        // Onboarding is marked complete below and never offered again, so an
        // unconfirmed pack write has to stop the flow here. Otherwise the user
        // lands on an empty feed with no way back to the pack step.
        const applied = await useRitualStore.getState().switchToPack(selectedPack);
        if (!applied) throw new Error('Starter pack not saved');
        useRitualStore.getState().setTimeSegment(selectedPack.tone);
      }
      if (!useRitualStore.getState().uid) {
        throw new Error('Not authenticated. Pack not saved');
      }
      await persistEnabledWindows({ ...ALL_WINDOWS_ON });
      await markOnboardingComplete();
      trackOnboardingFinished(step);
      onComplete();
      return true;
    } catch {
      // Release only here: the success path calls onComplete() and this view goes
      // away, but a failure has to leave the buttons usable for a retry.
      submit.release();
      Alert.alert('Could not finish setup', 'Your rituals were not saved. Check your connection and try again.');
      return false;
    }
  };

  const availableWindows = ONBOARDING_WINDOWS.filter((window) => isWindowUnlocked(window, isPro, isRevenueCatConfigured));
  const availablePacks = isPacksEnabled ? getAvailableOnboardingPacks(PACKS, new Set(availableWindows), isPro, isRevenueCatConfigured) : [];
  // Resolve strictly against what is currently on offer, with no fallback. If the
  // chosen pack stops being available mid-flow, substituting a different one would
  // silently hand the person rituals they did not pick, and resolving it from the full
  // catalogue instead would hand them a pack they are not entitled to. Dropping the
  // selection is the only honest option: `canContinue` goes false and the step asks
  // them to choose again. `previewPack` exists only so the preview and footer have
  // something to render before a choice is made.
  const selectedPack = availablePacks.find((pack) => pack.id === selectedPackId);
  const previewPack = selectedPack ?? PACKS[0];
  const preview = buildOnboardingPreview(customRitual, previewPack);
  // SIM-241: every part of the day is saved as on, and only the ones the person can open are
  // scheduled (decision 026). Saving just the previewed ritual's window, as 1.0.x did, left a
  // full-day buyer with one reminder a day for good. The preview lists exactly what is scheduled,
  // with the ritual's own window first so the sample nudge is for it.
  const remindedWindows = filterUnlockedWindows({ ...ALL_WINDOWS_ON }, isPro, isRevenueCatConfigured);
  const previewWindows = new Set<TimeOfDay>(
    [preview.window, ...ONBOARDING_WINDOWS].filter((window) => remindedWindows[window]),
  );

  const handleRequestNotifications = async () => {
    if (!submit.begin()) return;
    try {
      await enableOnboardingReminders(remindedWindows);
    } catch {
      // Notifications are optional; the personal ritual still gets saved.
    } finally {
      // Keeps the guard held straight through into the write.
      await finishSetup();
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.skipRow}>
        {step > 0 ? (
          <Touchable onPress={handleBack} style={styles.topAction} accessibilityRole="button" accessibilityLabel="Back" accessibilityState={{}}>
            <Text style={styles.skipText}>Back</Text>
          </Touchable>
        ) : <View style={styles.topAction} />}
        <Touchable
          onPress={handleSkip}
          style={styles.topAction}
          disabled={submit.busy}
          accessibilityRole="button"
          accessibilityLabel="Skip setup and open Today"
          accessibilityState={{ disabled: submit.busy, busy: submit.busy }}
        >
          <Text style={styles.skipText}>Skip for now</Text>
        </Touchable>
      </View>

      <View style={[styles.screenArea, { marginBottom: footerHeight }]}>
      {step === 0 && <WelcomeScreen heroRef={heroRef} onNext={handleNext} onSignIn={() => setSignInVisible(true)} />}
      {step === 1 && (
        <PackScreen
          heroRef={heroRef}
          selectedId={selectedPackId}
          hasCustomRitual={!!customRitual}
          customRitualName={customRitual?.name}
          options={availablePacks}
          onSelect={(id) => {
            setSelectedPackId(id);
            setCustomRitual(null);
          }}
          onStartCustom={() => setCustomEditorOpen(true)}
        />
      )}
      {step === 2 && <DoneScreen heroRef={heroRef} preview={preview} />}
      {step === 3 && (
        <NotifyScreen
          heroRef={heroRef}
          enabledWindows={previewWindows}
          firstRitualName={preview.rituals[0]?.n}
        />
      )}
      </View>

      <OnboardingFooter
        step={step}
        totalSteps={TOTAL_STEPS}
        packName={previewPack.name}
        hasCustomRitual={!!customRitual}
        canContinue={step !== 1 || !!customRitual || !!selectedPack}
        busy={submit.busy}
        onNext={handleNext}
        onRequestNotifications={handleRequestNotifications}
        onComplete={handleComplete}
        onLayout={handleFooterLayout}
      />
      <SignInSheet
        visible={signInVisible}
        onClose={() => setSignInVisible(false)}
        onAccountRestored={handleAccountRestored}
      />
      <AddRitualSheet
        visible={customEditorOpen}
        initialWindow={availableWindows[0] ?? 'morning'}
        availableWindows={availableWindows}
        onClose={() => setCustomEditorOpen(false)}
        onSave={(ritual) => {
          setCustomRitual(ritual);
          setCustomEditorOpen(false);
          handleNext();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  screenArea: { flex: 1 },
  skipRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingTop: 4 },
  topAction: { minWidth: 88, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  skipText: { fontFamily: Typography.captionBold.fontFamily, fontSize: 12, fontWeight: '600', color: Colors.textTertiary, letterSpacing: 0.2 },
});
