import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { MockInstance } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// On a `switched` account-link the Supabase session has rotated to the existing
// account's uid, but the store's uid (bound at initialize) is stale. The hook
// must re-initialize the store so it re-acquires the new session uid and reloads
// — which makes RevenueCat (watching the store uid) re-bind. A `linked` outcome
// keeps the same uid, so no re-init is needed.
const { initialize, getState, alert } = vi.hoisted(() => ({
  initialize: vi.fn(),
  getState: vi.fn(),
  alert: vi.fn(),
}));
vi.mock('react-native', () => ({ Alert: { alert } }));
vi.mock('./appleSignIn', () => ({
  isAppleSignInAvailable: () => Promise.resolve(false),
  signInWithApple: vi.fn(),
}));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: { getState },
}));

import * as Sentry from '@sentry/react-native';
import { signInWithApple } from './appleSignIn';
import { useAccountSignIn } from './useAccountSignIn';
import type { LinkOutcome } from '../backend/accountLinking';

beforeEach(() => {
  initialize.mockReset().mockResolvedValue(undefined);
  getState.mockReset().mockReturnValue({ initialize });
  alert.mockReset();
});

describe('useAccountSignIn handleOutcome', () => {
  it('re-initializes the store on a switched outcome (re-acquire uid → RC rebinds)', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useAccountSignIn(onDone));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'switched', uid: 'existing' } as LinkOutcome);
    });
    expect(initialize).toHaveBeenCalledOnce();
    expect(alert).toHaveBeenCalledWith('Welcome back', expect.any(String));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('does NOT re-initialize on a linked outcome (uid unchanged)', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useAccountSignIn(onDone));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'linked', uid: 'same' } as LinkOutcome);
    });
    expect(initialize).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledOnce();
  });

  // A `switched` outcome means the credential belonged to a pre-existing
  // account, so the person is a returning user, not a first-run one. Onboarding
  // uses this to bail out before its pack step can delete the restored library.
  it('reports a restored account on a switched outcome', async () => {
    const onAccountRestored = vi.fn();
    const { result } = renderHook(() => useAccountSignIn(vi.fn(), onAccountRestored));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'switched', uid: 'existing' } as LinkOutcome);
    });
    // The handler is invoked via a promise so failures stay contained, so it
    // lands on the next microtask rather than synchronously.
    await act(async () => { await Promise.resolve(); });
    expect(onAccountRestored).toHaveBeenCalledOnce();
  });

  it('does NOT report a restored account on a linked outcome', async () => {
    const onAccountRestored = vi.fn();
    const { result } = renderHook(() => useAccountSignIn(vi.fn(), onAccountRestored));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'linked', uid: 'same' } as LinkOutcome);
    });
    await act(async () => { await Promise.resolve(); });
    expect(onAccountRestored).not.toHaveBeenCalled();
  });

  it('still works for callers that pass no restore handler', () => {
    const onDone = vi.fn();
    const { result } = renderHook(() => useAccountSignIn(onDone));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'switched', uid: 'existing' } as LinkOutcome);
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  // Callers pass async handlers (OnboardingView awaits markOnboardingComplete),
  // so a rejection must not escape as an unhandled promise rejection.
  it('contains a rejecting async restore handler', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onDone = vi.fn();
    const onAccountRestored = vi.fn().mockRejectedValue(new Error('storage full'));

    const { result } = renderHook(() => useAccountSignIn(onDone, onAccountRestored));
    act(() => {
      result.current.providerSignIn.onOutcome({ status: 'switched', uid: 'existing' } as LinkOutcome);
    });
    await act(async () => { await Promise.resolve(); });

    expect(onAccountRestored).toHaveBeenCalledOnce();
    // Routed through reportHandledError, which keeps the console call and adds a
    // Sentry report alongside it — see src/utils/reportHandledError.ts.
    expect(consoleError).toHaveBeenCalledWith(
      'Account restore handler failed',
      expect.any(Error),
    );
    // Dismissal must still happen so the sheet is never left stuck open.
    expect(onDone).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it('contains a synchronously throwing restore handler', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onDone = vi.fn();
    const onAccountRestored = vi.fn(() => { throw new Error('boom'); });

    const { result } = renderHook(() => useAccountSignIn(onDone, onAccountRestored));
    expect(() => act(() => {
      result.current.providerSignIn.onOutcome({ status: 'switched', uid: 'existing' } as LinkOutcome);
    })).not.toThrow();

    expect(onDone).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

// SIM-218: build 24 only alerted, so the Firebase code behind "Sign-in failed"
// was never seen. Every failure except a cancel is now reported, sanitized.
describe('useAccountSignIn handleError', () => {
  const EMAIL = 'someone@privaterelay.appleid.com';
  // A Firebase auth error once the link asked for the IdP credential: its
  // customData carries the Apple id token, the pendingToken and the email.
  const firebaseError = () => Object.assign(new Error('Firebase: Error (auth/missing-or-invalid-nonce).'), {
    code: 'auth/missing-or-invalid-nonce',
    customData: { email: EMAIL, _tokenResponse: { oauthIdToken: 'apple-id-token', pendingToken: 'pending-token' } },
  });
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    vi.mocked(Sentry.captureException).mockClear();
    vi.mocked(signInWithApple).mockReset();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  const reportedMessages = () =>
    vi.mocked(Sentry.captureException).mock.calls.map(([reported]) => (reported as Error).message);
  // The event, its scope and the console breadcrumb: everything that leaves the device.
  const everythingSent = () => JSON.stringify([
    vi.mocked(Sentry.captureException).mock.calls.map(([reported, scope]) =>
      [(reported as Error).message, (reported as Error).stack, scope]),
    consoleError.mock.calls.map(String),
  ]);

  it('reports a failed Apple sign-in with its code, then alerts', async () => {
    vi.mocked(signInWithApple).mockRejectedValue(firebaseError());
    const { result } = renderHook(() => useAccountSignIn(vi.fn()));

    await act(async () => { await result.current.signInApple(); });

    expect(reportedMessages()).toEqual(['Sign-in failed at link-precondition: auth/missing-or-invalid-nonce']);
    expect(alert).toHaveBeenCalledWith('Sign-in failed', 'Could not sign in. Please try again.');
    expect(result.current.busy).toBe(false);
    const sent = everythingSent();
    [EMAIL, 'apple-id-token', 'pending-token'].forEach((secret) => expect(sent).not.toContain(secret));
  });

  it('reports a failure from a provider button, then alerts', () => {
    const { result } = renderHook(() => useAccountSignIn(vi.fn()));
    act(() => {
      result.current.providerSignIn.onError({ code: 'auth/network-request-failed' });
    });
    expect(reportedMessages()).toEqual(['Sign-in failed at link-precondition: auth/network-request-failed']);
    expect(alert).toHaveBeenCalledWith('Sign-in failed', expect.any(String));
  });

  it('neither reports nor alerts when the person cancels the provider sheet', async () => {
    vi.mocked(signInWithApple).mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    const { result } = renderHook(() => useAccountSignIn(vi.fn()));

    await act(async () => { await result.current.signInApple(); });
    act(() => {
      result.current.providerSignIn.onError({ code: 'ERR_REQUEST_CANCELED' });
    });

    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });
});
