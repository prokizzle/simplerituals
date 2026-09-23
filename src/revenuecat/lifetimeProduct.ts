import type { PRODUCT_CATEGORY, PurchasesPackage } from 'react-native-purchases';
import { reportHandledError } from '../utils/reportHandledError';

export const LIFETIME_PRODUCT_ID = 'com.feelingmindful.simplerituals.pro.lifetime';
export const LIFETIME_PRODUCT_CATEGORY =
  'NON_SUBSCRIPTION' as PRODUCT_CATEGORY;

export function isLifetimePackage(pkg: PurchasesPackage): boolean {
  return pkg.product.identifier === LIFETIME_PRODUCT_ID
    && pkg.product.productCategory === LIFETIME_PRODUCT_CATEGORY;
}

export function assertLifetimePackage(pkg: PurchasesPackage): void {
  if (!isLifetimePackage(pkg)) {
    throw new Error('RevenueCat package is not the Simple Rituals lifetime product');
  }
}

export function filterLifetimePackages(packages: PurchasesPackage[]): PurchasesPackage[] {
  const kept = packages.filter((pkg) => {
    if (isLifetimePackage(pkg)) return true;
    console.warn('RevenueCat package rejected by lifetime allowlist', {
      packageIdentifier: pkg.identifier,
      productIdentifier: pkg.product.identifier,
      productCategory: pkg.product.productCategory,
    });
    return false;
  });

  // Rejecting individual packages is normal — the offering may legitimately
  // carry others. Rejecting *every* package is not: the paywall then renders
  // with nothing to buy and no error anywhere, which is a silent revenue
  // failure. That is the case worth reporting, and only once per load.
  if (packages.length > 0 && kept.length === 0) {
    reportHandledError('RevenueCat offering contains no lifetime package', new Error('lifetime package missing'), {
      offered: packages.map((pkg) => pkg.product.identifier),
      expected: LIFETIME_PRODUCT_ID,
    });
  }

  return kept;
}
