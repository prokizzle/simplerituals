import { beforeEach, describe, expect, it, vi } from 'vitest';

const { logEvent, impression } = vi.hoisted(() => ({ logEvent: vi.fn(), impression: vi.fn() }));
vi.mock('../observability/sentry', () => ({ logPurchaseFunnelEvent: logEvent }));
vi.mock('react-native-purchases', () => ({
  default: {
    PURCHASES_ERROR_CODE: {
      PAYMENT_PENDING_ERROR: '20',
      PURCHASE_CANCELLED_ERROR: '1',
    },
    trackCustomPaywallImpression: impression,
  },
}));

import { trackPaywallView, trackPurchase, trackRestore, type PaywallTrigger } from './purchaseFunnel';

describe('purchase funnel telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    impression.mockResolvedValue(undefined);
  });

  it.each<PaywallTrigger>(['locked_window', 'add_on_locked', 'settings_card'])(
    'tracks the %s paywall trigger and RevenueCat impression', (trigger) => {
      trackPaywallView(trigger);

      expect(logEvent).toHaveBeenCalledWith('paywall_viewed', { trigger });
      expect(impression).toHaveBeenCalledWith({ paywallId: 'full_day_unlock' });
    },
  );

  it('tracks a successful purchase around the RevenueCat operation', async () => {
    const purchase = vi.fn().mockResolvedValue('customer-info');

    await expect(trackPurchase(purchase)).resolves.toBe('customer-info');

    expect(purchase).toHaveBeenCalledOnce();
    expect(logEvent).toHaveBeenNthCalledWith(1, 'purchase_started');
    expect(logEvent).toHaveBeenNthCalledWith(2, 'purchase_completed');
  });

  it('reports pending purchases separately from failures', async () => {
    const error = Object.assign(new Error('pending'), { code: '20' });

    await expect(trackPurchase(() => Promise.reject(error))).rejects.toBe(error);

    expect(logEvent).toHaveBeenLastCalledWith('purchase_pending', { error_code: '20' });
  });

  it('tracks cancellation separately from purchase failure', async () => {
    const error = Object.assign(new Error('cancelled'), { code: '1' });

    await expect(trackPurchase(() => Promise.reject(error))).rejects.toBe(error);

    expect(logEvent).toHaveBeenLastCalledWith('purchase_cancelled', { error_code: '1' });
  });

  it('records failed purchases with their RevenueCat error code', async () => {
    const error = Object.assign(new Error('store unavailable'), { code: '2' });

    await expect(trackPurchase(() => Promise.reject(error))).rejects.toBe(error);

    expect(logEvent).toHaveBeenLastCalledWith('purchase_failed', { error_code: '2' });
  });

  it.each([true, false])('records restored entitlement state: %s', async (entitled) => {
    const result = { entitled };

    await expect(trackRestore(async () => result, (value) => value.entitled)).resolves.toBe(result);

    expect(logEvent).toHaveBeenNthCalledWith(1, 'restore_started');
    expect(logEvent).toHaveBeenNthCalledWith(2, 'restore_completed', { entitled });
  });

  it('records restore failures with their RevenueCat error code', async () => {
    const error = Object.assign(new Error('offline'), { code: '10' });

    await expect(trackRestore(() => Promise.reject(error), () => false)).rejects.toBe(error);

    expect(logEvent).toHaveBeenLastCalledWith('restore_failed', { error_code: '10' });
  });

  it('keeps telemetry failures from interrupting impression tracking', () => {
    impression.mockImplementationOnce(() => { throw new Error('RevenueCat unavailable'); });

    expect(() => trackPaywallView('locked_window')).not.toThrow();
  });
});
