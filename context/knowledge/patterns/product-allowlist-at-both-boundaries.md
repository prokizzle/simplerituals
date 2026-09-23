# Pattern: Catalog allowlist enforced at both the render and the purchase boundary

## Description

Server-controlled catalog data is validated against a hard-coded allowlist twice: a filter before
anything enters UI state, with a diagnostic warning per rejected item, and an assert that throws
immediately before the purchase call. Both share one predicate.

The provider that loads the catalog clears its data to `null` on failure and sets its ready flag in
a `finally`, so an allowlist rejection and a network failure land in the same designed, tested
empty-with-retry state.

## When to Use

Whenever the app renders or transacts on a catalog controlled outside the repo.

Filtering alone still leaves the purchase path open. Asserting alone still renders the wrong card.
Always log the rejected item's identifying fields, otherwise a dashboard misconfiguration presents
as an inexplicably empty screen.

## Pattern

Export the exact expected identifiers as constants. One predicate both boundaries use.

`filterXs(items)` keeps matches and `console.warn`s each rejection with its identifying fields;
`assertX(item)` throws a named error before the SDK is called.

Apply the filter inside the loader before `setState`, and the assert as the first line of the
purchase action.

In the provider: `catch` → log → clear to `null` with a comment stating why stale is worse,
`finally` → set ready, and expose the loader so a Retry button can drive it.

## Example

```typescript
// src/revenuecat/lifetimeProduct.ts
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
  return packages.filter((pkg) => {
    if (isLifetimePackage(pkg)) return true;
    console.warn('RevenueCat package rejected by lifetime allowlist', {
      packageIdentifier: pkg.identifier,
      productIdentifier: pkg.product.identifier,
      productCategory: pkg.product.productCategory,
    });
    return false;
  });
}

// src/revenuecat/provider.tsx — boundary 1: nothing un-allowlisted reaches state
  const reloadOfferings = useCallback(async () => {
    try {
      const all = await Purchases.getOfferings();
      setOfferings(all.current ? filterLifetimePackages(all.current.availablePackages) : null);
    } catch (e) {
      console.error('RevenueCat offerings load failed:', e);
      // Clear so the paywall shows the retry state instead of stale data.
      setOfferings(null);
    } finally {
      setIsReady(true);
    }
  }, []);

// boundary 2: nothing un-allowlisted is ever purchased
  const purchasePackage = useCallback(async (pkg: PurchasesPackage) => {
    assertLifetimePackage(pkg);
    const { customerInfo: info } = await Purchases.purchasePackage(pkg);
    setCustomerInfo(info);
    return info;
  }, []);
```

## Files Using This Pattern

- `src/revenuecat/lifetimeProduct.ts` — the constants, the shared predicate, the assert and the
  logging filter; the whole allowlist lives in one file.
- `src/revenuecat/lifetimeProduct.test.ts` — covers the right-id/wrong-category and
  wrong-id/right-category rejections that a single-field check would miss.
- `src/revenuecat/provider.tsx` — applies the filter in `reloadOfferings` and the assert in
  `purchasePackage`; clears to `null` on failure and sets ready in `finally`.
- `src/components/PaywallProducts.tsx` — renders only lifetime copy, so nothing subscription-shaped
  can appear even if a bad package reached the view.
- `src/components/PaywallProducts.test.tsx` — asserts the absence of subscription copy for a
  deliberately mis-typed package.
- `src/components/PaywallView.test.tsx` — covers the empty-with-retry state the failure path lands
  in.

## Related

- [RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](../../decisions/011-revenuecat-lifetime-only-and-uid-bound.md)
- [One-time full-day unlock](../../intent/feature-full-day-unlock.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
