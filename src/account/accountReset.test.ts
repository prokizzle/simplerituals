import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { notifyAccountReset, onAccountReset } from './accountReset';
import { useAccountResetRecovery } from './useAccountResetRecovery';

// SIM-246: deleting an account cleared storage and the store, but App had read the onboarding
// flag and minted its anonymous session once, at mount. Nothing re-ran either, so the app sat on an
// empty rituals list with no account and no way to create a ritual.
describe('account reset signal', () => {
  it('reaches every subscriber until it unsubscribes', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onAccountReset(a);
    const offB = onAccountReset(b);
    notifyAccountReset();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    offA();
    notifyAccountReset();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    offB();
  });
});

describe('useAccountResetRecovery', () => {
  it('returns the app to onboarding and signs in a fresh account after a reset', () => {
    const initialize = vi.fn();
    const showOnboarding = vi.fn();
    renderHook(() => useAccountResetRecovery({ initialize, showOnboarding }));
    expect(initialize).not.toHaveBeenCalled();
    act(() => notifyAccountReset());
    expect(showOnboarding).toHaveBeenCalledTimes(1);
    expect(initialize).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the app unmounts', () => {
    const initialize = vi.fn();
    const showOnboarding = vi.fn();
    const { unmount } = renderHook(() => useAccountResetRecovery({ initialize, showOnboarding }));
    unmount();
    notifyAccountReset();
    expect(initialize).not.toHaveBeenCalled();
    expect(showOnboarding).not.toHaveBeenCalled();
  });
});
