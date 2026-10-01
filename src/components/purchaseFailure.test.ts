import { describe, expect, it } from 'vitest';
import { purchaseFailureAlert } from './purchaseFailure';

describe('purchaseFailureAlert', () => {
  it('stays silent when the buyer cancelled', () => {
    expect(purchaseFailureAlert({ userCancelled: true, code: '1' }, 'android')).toBeNull();
  });

  it('reports a pending Google Play payment as pending, not failed', () => {
    const alert = purchaseFailureAlert({ code: '20', message: 'The payment is pending.' }, 'android');

    expect(alert).toEqual({
      title: 'Payment pending',
      message: 'Pro unlocks once Google Play confirms it.',
    });
    expect(`${alert?.title}: ${alert?.message}`).toBe(
      'Payment pending: Pro unlocks once Google Play confirms it.',
    );
  });

  it('treats a numeric pending code the same as the string one', () => {
    expect(purchaseFailureAlert({ code: 20 }, 'android')?.title).toBe('Payment pending');
  });

  it('names the App Store for a pending iOS payment (Ask to Buy)', () => {
    expect(purchaseFailureAlert({ code: '20' }, 'ios')?.message).toBe(
      'Pro unlocks once the App Store confirms it.',
    );
  });

  it('passes any other store error through as a failure', () => {
    expect(purchaseFailureAlert({ code: '2', message: 'Store problem' }, 'android')).toEqual({
      title: 'Purchase failed',
      message: 'Store problem',
    });
  });

  it.each([undefined, null, {}, { message: '' }, { message: 42 }])(
    'falls back to a generic retry message for %j',
    (error) => {
      expect(purchaseFailureAlert(error, 'android')).toEqual({
        title: 'Purchase failed',
        message: 'Please try again.',
      });
    },
  );
});
