import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { logIn } = vi.hoisted(() => ({ logIn: vi.fn() }));
vi.mock('react-native-purchases', () => ({ default: { logIn } }));

import { useRevenueCatIdentity } from './useRevenueCatIdentity';

describe('useRevenueCatIdentity', () => {
  beforeEach(() => {
    logIn.mockReset();
    logIn.mockResolvedValue({ customerInfo: { id: 'ci_1' } });
  });

  it('does not log in when there is no uid', () => {
    renderHook(() => useRevenueCatIdentity(null, vi.fn()));
    expect(logIn).not.toHaveBeenCalled();
  });

  it('logs in with the uid and forwards the customer info', async () => {
    const onInfo = vi.fn();
    renderHook(() => useRevenueCatIdentity('user_123', onInfo));
    // Await both: logIn runs inside a useEffect, so it may not have fired by the
    // time renderHook returns under some React/testing-library schedulers.
    await waitFor(() => expect(logIn).toHaveBeenCalledWith('user_123'));
    await waitFor(() => expect(onInfo).toHaveBeenCalledWith({ id: 'ci_1' }));
  });

  it('re-binds when the uid changes in the switched-account path', async () => {
    // After a `switched` account-link the store re-initializes and its uid flips
    // to the existing account's uuid; the hook must re-run Purchases.logIn so
    // RevenueCat entitlements follow the new uid, not stay on the anon one.
    const onInfo = vi.fn();
    const { rerender } = renderHook(({ uid }) => useRevenueCatIdentity(uid, onInfo), {
      initialProps: { uid: 'anon_uid' },
    });
    await waitFor(() => expect(logIn).toHaveBeenCalledWith('anon_uid'));

    rerender({ uid: 'existing_uid' });
    await waitFor(() => expect(logIn).toHaveBeenCalledWith('existing_uid'));
    expect(logIn).toHaveBeenCalledTimes(2);
  });
});
