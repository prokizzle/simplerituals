import Purchases from 'react-native-purchases';
import {
  logPurchaseFunnelEvent,
  type PaywallTrigger,
} from '../observability/sentry';
import { track } from '../analytics/analytics';

export type { PaywallTrigger } from '../observability/sentry';

function revenueCatErrorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return 'unknown';
  const { code } = error;
  return typeof code === 'string' ? code : 'unknown';
}

export function trackPaywallView(trigger: PaywallTrigger): void {
  logPurchaseFunnelEvent('paywall_viewed', { trigger });
  track('paywall_viewed', { trigger });
  try {
    void Purchases.trackCustomPaywallImpression({ paywallId: 'full_day_unlock' }).catch(() => {});
  } catch {
    // RevenueCat may not be configured; the Sentry event remains useful on its own.
  }
}

export async function trackPurchase<T>(purchase: () => Promise<T>): Promise<T> {
  logPurchaseFunnelEvent('purchase_started');
  track('purchase_started');
  try {
    const result = await purchase();
    logPurchaseFunnelEvent('purchase_completed');
    track('purchase_completed');
    return result;
  } catch (error) {
    const code = revenueCatErrorCode(error);
    if (code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) {
      logPurchaseFunnelEvent('purchase_pending', { error_code: code });
      track('purchase_pending');
    } else if (code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
      logPurchaseFunnelEvent('purchase_cancelled', { error_code: code });
      track('purchase_cancelled');
    } else {
      logPurchaseFunnelEvent('purchase_failed', { error_code: code });
      track('purchase_failed');
    }
    throw error;
  }
}

export async function trackRestore<T>(
  restore: () => Promise<T>,
  hasEntitlement: (result: T) => boolean,
): Promise<T> {
  logPurchaseFunnelEvent('restore_started');
  try {
    const result = await restore();
    logPurchaseFunnelEvent('restore_completed', { entitled: hasEntitlement(result) });
    return result;
  } catch (error) {
    logPurchaseFunnelEvent('restore_failed', { error_code: revenueCatErrorCode(error) });
    throw error;
  }
}
