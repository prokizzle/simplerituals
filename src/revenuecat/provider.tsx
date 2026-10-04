import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import Purchases, {
  CustomerInfo,
  PurchasesPackage,
} from 'react-native-purchases';
import { configureRevenueCat, isRevenueCatConfigured, ENTITLEMENT_ID } from './config';
import { useRevenueCatIdentity } from './useRevenueCatIdentity';
import { assertLifetimePackage, filterLifetimePackages } from './lifetimeProduct';
import { useRitualStore } from '../store/ritualStore';
import { reportHandledError } from '../utils/reportHandledError';
import { notePurchaseFlow } from '../review/reviewPrompt';
import { trackPurchase, trackRestore } from './purchaseFunnel';

interface RCContextValue {
  customerInfo: CustomerInfo | null;
  isPro: boolean;
  isReady: boolean;
  offerings: PurchasesPackage[] | null;
  refreshCustomerInfo: () => Promise<CustomerInfo>;
  reloadOfferings: () => Promise<void>;
  purchasePackage: (pkg: PurchasesPackage) => Promise<CustomerInfo>;
  restorePurchases: () => Promise<CustomerInfo>;
}

const RCContext = createContext<RCContextValue | null>(null);

export function RevenueCatProvider({ children }: { children: React.ReactNode }) {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [offerings, setOfferings] = useState<PurchasesPackage[] | null>(null);
  const [isReady, setIsReady] = useState(false);
  const uid = useRitualStore((s) => s.uid);

  const reloadOfferings = useCallback(async () => {
    try {
      const all = await Purchases.getOfferings();
      setOfferings(all.current ? filterLifetimePackages(all.current.availablePackages) : null);
    } catch (e) {
      reportHandledError('RevenueCat offerings load failed', e);
      // Clear so the paywall shows the retry state instead of stale data.
      setOfferings(null);
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!configureRevenueCat()) {
      setIsReady(true);
      return;
    }
    // No getCustomerInfo here: useRevenueCatIdentity logs in with the Firebase
    // uid and is the authoritative source; a mount getCustomerInfo can resolve
    // after logIn and overwrite the authed info with anonymous. The listener
    // keeps customerInfo current regardless.
    reloadOfferings();
    Purchases.addCustomerInfoUpdateListener(setCustomerInfo);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(setCustomerInfo);
    };
  }, [reloadOfferings]);

  useRevenueCatIdentity(isRevenueCatConfigured ? uid : null, setCustomerInfo);

  const isPro =
    customerInfo?.entitlements.active[ENTITLEMENT_ID]?.isActive ?? false;

  const refreshCustomerInfo = useCallback(async (): Promise<CustomerInfo> => {
    const info = await Purchases.getCustomerInfo();
    setCustomerInfo(info);
    return info;
  }, []);

  const purchasePackage = useCallback(async (pkg: PurchasesPackage) => {
    assertLifetimePackage(pkg);
    notePurchaseFlow();
    try {
      return await trackPurchase(async () => {
        const { customerInfo: info } = await Purchases.purchasePackage(pkg);
        setCustomerInfo(info);
        return info;
      });
    } finally {
      notePurchaseFlow();
    }
  }, []);

  const restorePurchases = useCallback(async () => {
    notePurchaseFlow();
    try {
      return await trackRestore(async () => {
        const info = await Purchases.restorePurchases();
        setCustomerInfo(info);
        return info;
      }, (info) => Boolean(info.entitlements.active[ENTITLEMENT_ID]?.isActive));
    } finally {
      notePurchaseFlow();
    }
  }, []);

  return (
    <RCContext.Provider
      value={{
        customerInfo,
        isPro,
        isReady,
        offerings,
        refreshCustomerInfo,
        reloadOfferings,
        purchasePackage,
        restorePurchases,
      }}
    >
      {children}
    </RCContext.Provider>
  );
}

export function useRevenueCat(): RCContextValue {
  const ctx = useContext(RCContext);
  if (!ctx) throw new Error('useRevenueCat must be used within RevenueCatProvider');
  return ctx;
}
