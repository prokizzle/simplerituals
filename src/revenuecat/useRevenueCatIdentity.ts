import { useEffect } from 'react';
import Purchases, { CustomerInfo } from 'react-native-purchases';
import { reportHandledError } from '../utils/reportHandledError';

/**
 * Bind the RevenueCat identity to the Firebase uid so entitlements travel with
 * the user instead of an ephemeral per-install RevenueCat anonymous id. Without
 * this, a purchase is tied to the install and cannot be reconciled with the
 * user's data after a reinstall or device change.
 */
export function useRevenueCatIdentity(
  uid: string | null,
  onInfo: (info: CustomerInfo) => void,
): void {
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    Purchases.logIn(uid)
      .then(({ customerInfo }) => {
        if (!cancelled) onInfo(customerInfo);
      })
      .catch((e) => reportHandledError('RevenueCat logIn failed', e));
    return () => {
      cancelled = true;
    };
  }, [uid, onInfo]);
}
