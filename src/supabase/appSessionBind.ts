import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSupabaseBackend } from '../backend/flags';
import { sessionBindReporter } from '../observability/sessionBindReporter';
import { supabase } from './config';
import { createLaunchBinder, type EnsureBound, type LaunchBindResult } from './launchBind';
import {
  createSessionBinder,
  type BindableSession,
  type BindEvidence,
  type BindOutcome,
  type SessionBinder,
} from './sessionBind';
import { isSignInActive } from './signInActivity';

/**
 * The session bind's production wiring: Simple Rituals to app=simplerituals (SIM-236, ADR 022 D12;
 * a port of BecomingOne's BOI-24 wiring). Rules live in sessionBind.ts and launchBind.ts; this binds
 * them to supabase-js, AsyncStorage and the Sentry reporter in observability/.
 *
 * Two entry points, neither of which throws and neither of which may be called from an
 * onAuthStateChange callback (see sessionBind.ts):
 *   - ensureAppSessionBound: from ensureAuth on the Supabase path, after ensureSupabaseAuth. It reads
 *     the live session, so it binds the anonymous session signInAnonymously just minted, and one an
 *     earlier launch minted but never bound;
 *   - bindAppSignIn: after an Apple linkIdentity or its signInWithIdToken switch (accountLinking.ts).
 *
 * Release builds run on Firebase (backend/flags.ts), so with the flag off nothing is created and both
 * entry points answer 'not-bound' without touching supabase-js, whose client is built on first use.
 *
 * Reports carry only fixed-vocabulary tags.
 */

export type NotBound = 'not-bound';

const reporter = sessionBindReporter;

const liveSession = async (): Promise<BindableSession | null> => (await supabase.auth.getSession()).data.session;

function createBinders(): { binder: SessionBinder; ensureBound: EnsureBound } {
  const binder = createSessionBinder({
    app: 'simplerituals',
    client: {
      invoke: (name, options) => supabase.functions.invoke(name, options),
      getSession: liveSession,
      refreshSession: async () => ({ error: (await supabase.auth.refreshSession()).error }),
    },
    reporter,
    isSignInActive,
  });
  const ensureBound = createLaunchBinder({
    app: 'simplerituals',
    getSession: liveSession,
    isSignInActive,
    // The marker is not a secret, so it lives in AsyncStorage.
    readMarker: async (key) => {
      try {
        return (await AsyncStorage.getItem(key)) !== null;
      } catch {
        return false;
      }
    },
    writeMarker: async (key) => {
      try {
        await AsyncStorage.setItem(key, '1');
      } catch {
        reporter.breadcrumb('bind marker not saved', {}, 'warning');
      }
    },
    bind: (session, site) => binder.bindAndRefresh(session, null, site),
    breadcrumb: (message) => reporter.breadcrumb(message, {}, 'warning'),
  });
  return { binder, ensureBound };
}

const binders = useSupabaseBackend ? createBinders() : null;

/** Ensure-bound: binds the live session if it is anonymous and unbound. Never throws. */
export function ensureAppSessionBound(): Promise<LaunchBindResult | NotBound> {
  if (!binders) return Promise.resolve('not-bound');
  return binders.ensureBound();
}

/**
 * Binds the session a sign-in just minted, with that sign-in's id_token and an Apple sign-in's RAW
 * nonce, then starts a refresh so the next access token carries the app claim. Never throws; a
 * refusal resolves 'refused' and leaves the sign-in signed in. A Google sign-in is skipped.
 */
export function bindAppSignIn(
  session: BindableSession | null | undefined,
  evidence: BindEvidence,
  site: 'linkIdentity' | 'signInWithIdToken',
): Promise<BindOutcome | NotBound> {
  if (!binders) return Promise.resolve('not-bound');
  return binders.binder.bindAndRefresh(session, evidence, site);
}
