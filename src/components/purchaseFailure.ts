import type { PURCHASES_ERROR_CODE } from 'react-native-purchases';

// RevenueCat's code for a purchase the store accepted but has not charged yet:
// Google Play's slow payment methods (cash, some carriers) and Ask to Buy on
// iOS. A type-only import keeps the native module out of this pure helper while
// still tying the literal to the SDK's enum.
const PAYMENT_PENDING_ERROR: `${PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR}` = '20';

export interface PurchaseFailureAlert {
  title: string;
  message: string;
}

interface PurchaseError {
  code?: unknown;
  message?: unknown;
  userCancelled?: unknown;
}

function storeName(os: string): string {
  return os === 'ios' ? 'the App Store' : 'Google Play';
}

/**
 * What to tell someone whose purchase did not complete, or null to say nothing
 * (they cancelled it themselves). A pending payment is not a failure: the
 * entitlement arrives once the store confirms the charge, so it gets its own
 * copy instead of "Purchase failed". OS-taking for the same reason as
 * paywallLegal: the test alias pins Platform.OS to 'web'.
 */
export function purchaseFailureAlert(error: unknown, os: string): PurchaseFailureAlert | null {
  const e = (error ?? {}) as PurchaseError;
  if (e.userCancelled) return null;
  // The bridge has sent the code as a string, but compare by value so a numeric 20 from either
  // platform still reads as pending rather than "Purchase failed".
  if (e.code !== undefined && e.code !== null && String(e.code) === PAYMENT_PENDING_ERROR) {
    return {
      title: 'Payment pending',
      message: `Pro unlocks once ${storeName(os)} confirms it.`,
    };
  }
  const message = typeof e.message === 'string' && e.message ? e.message : 'Please try again.';
  return { title: 'Purchase failed', message };
}
