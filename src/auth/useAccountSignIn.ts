import { useEffect, useState, useCallback } from 'react';
import { Alert } from 'react-native';
import { isAppleSignInAvailable, signInWithApple } from './appleSignIn';
import { useRitualStore } from '../store/ritualStore';
import type { LinkOutcome } from '../backend/accountLinking';
import { reportHandledError } from '../utils/reportHandledError';
import { reportSignInFailure } from './reportSignInFailure';

// Both providers report a user-dismissed prompt with this code (Apple's native
// sheet and expo-auth-session's Google cancel) — never surfaced as an error.
const SIGN_IN_CANCELLED = 'ERR_REQUEST_CANCELED';

/**
 * Wiring for a provider button that owns its own auth hook. The Google button
 * keeps the throwing expo-auth-session hook (mounted only when configured), so
 * it drives shared busy state via begin() and reports completion via the
 * outcome/error callbacks rather than the parent reaching into the hook.
 */
export interface ProviderSignIn {
  busy: boolean;
  begin: () => void;
  onOutcome: (outcome: LinkOutcome) => void;
  onError: (error: unknown) => void;
}

interface AccountSignIn {
  appleAvailable: boolean;
  busy: boolean;
  signInApple: () => Promise<void>;
  providerSignIn: ProviderSignIn;
}

/**
 * Account sign-in actions + state, shared by every sign-in entry point.
 *
 * `onAccountRestored` fires only for a `switched` outcome — the credential
 * belonged to a pre-existing account, so this person is a returning user whose
 * library was just merged back in. Onboarding uses it to bail out before its
 * pack step would delete that library.
 */
export function useAccountSignIn(
  onDone: () => void,
  onAccountRestored?: () => void,
): AccountSignIn {
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    isAppleSignInAvailable().then(setAppleAvailable);
  }, []);

  const handleOutcome = useCallback(
    (outcome: LinkOutcome) => {
      setBusy(false);
      if (outcome.status === 'switched') {
        // The session rotated to the pre-existing account (NEW uid); the store's
        // uid is now stale. Re-initialize so it re-acquires the new session uid
        // (ensureAuth → existing session) and reloads the merged data. Setting
        // the store uid re-runs the RevenueCat identity hook → Purchases.logIn
        // (newUid), so entitlements follow the switched account. Fire-and-forget
        // — the reload happens behind the screen we're dismissing.
        void useRitualStore.getState().initialize();
        Alert.alert(
          'Welcome back',
          'This account already existed, so we signed you in and merged your rituals.',
        );
        // Callers pass async handlers (onboarding awaits an AsyncStorage
        // write), so route the call through a promise: this contains a
        // synchronous throw and an async rejection alike, keeping a failed
        // handler from escaping as an unhandled rejection or from skipping
        // the onDone() below that dismisses the sheet.
        if (onAccountRestored) {
          void Promise.resolve()
            .then(onAccountRestored)
            .catch((e) => reportHandledError('Account restore handler failed', e));
        }
      }
      onDone();
    },
    [onDone, onAccountRestored],
  );

  const handleError = useCallback((e: unknown) => {
    setBusy(false);
    if ((e as { code?: string })?.code === SIGN_IN_CANCELLED) return;
    // Sanitized: the stage and code, never the error, which can carry tokens and the email.
    reportSignInFailure(e);
    Alert.alert('Sign-in failed', 'Could not sign in. Please try again.');
  }, []);

  const begin = useCallback(() => setBusy(true), []);

  const signInApple = useCallback(async () => {
    begin();
    try {
      handleOutcome(await signInWithApple());
    } catch (e) {
      handleError(e);
    }
  }, [begin, handleOutcome, handleError]);

  const providerSignIn: ProviderSignIn = {
    busy,
    begin,
    onOutcome: handleOutcome,
    onError: handleError,
  };

  return { appleAvailable, busy, signInApple, providerSignIn };
}
