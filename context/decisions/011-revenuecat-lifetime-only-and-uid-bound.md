# Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid

## Context
The app sells a single one-time unlock and needs entitlement state at runtime, a
restore path, and a catalog that can change without a build. `SPEC.md` §C8 fixes the
product shape: "Pro = non-consumable lifetime purchase; ⊥ subscription
products/copy/actions", and I.iap names the exact identifiers — product
`com.feelingmindful.simplerituals.pro.lifetime` with
`PRODUCT_CATEGORY.NON_SUBSCRIPTION`, entitlement `Simple Rituals Pro`.

But the catalog is server-controlled, so a mis-scoped offering could surface a
subscription package the app has no legal copy for — V13/V14 make filtering an
invariant. And RevenueCat defaults to a per-install anonymous id, so an entitlement
would be tied to the installation and lost on reinstall or during an account switch.

## Decision
Use RevenueCat (`react-native-purchases ^10.2.0`) behind one `RevenueCatProvider`
context (`src/revenuecat/provider.tsx`) that owns `customerInfo`, `offerings`,
`isReady`, and the `purchasePackage` / `restorePurchases` / `refreshCustomerInfo` /
`reloadOfferings` actions, deriving

```ts
const isPro = customerInfo?.entitlements.active[ENTITLEMENT_ID]?.isActive ?? false;
```

with `ENTITLEMENT_ID = 'Simple Rituals Pro'`. `App.tsx` wraps the entire tree in
`<RevenueCatProvider>` — outside the onboarding/feed branch — so gating is available
during setup too.

**Exactly one product is allowlisted, at both boundaries.**
`src/revenuecat/lifetimeProduct.ts` defines `isLifetimePackage` as an identifier *and*
category match, and exposes two enforcement points:

```ts
export function filterLifetimePackages(packages: PurchasesPackage[]): PurchasesPackage[] {
  return packages.filter((pkg) => {
    if (isLifetimePackage(pkg)) return true;
    console.warn('RevenueCat package rejected by lifetime allowlist', { ... });
    return false;
  });
}
```

`reloadOfferings` runs every package through `filterLifetimePackages` before it reaches
state; `purchasePackage` calls `assertLifetimePackage(pkg)` — which throws
"RevenueCat package is not the Simple Rituals lifetime product" — *before*
`Purchases.purchasePackage` is invoked.

**Identity is bound to the uid.** `useRevenueCatIdentity(uid, onInfo)` calls
`Purchases.logIn(uid)` in a `useEffect` keyed on `uid`, with a `cancelled` guard; the
provider passes `isRevenueCatConfigured ? uid : null` from the store. Its header
states the reason: "Without this, a purchase is tied to the install and cannot be
reconciled with the user's data after a reinstall or device change."
`finishAccountMigration` in `src/firebase/accountMigrationFlow.ts` additionally
re-binds explicitly to the destination uid before clearing its journal.

**No mount-time customer-info read.** The provider's effect is commented: "No
getCustomerInfo here: useRevenueCatIdentity logs in with the Firebase uid and is the
authoritative source; a mount getCustomerInfo can resolve after logIn and overwrite
the authed info with anonymous. The listener keeps customerInfo current regardless."
`Purchases.addCustomerInfoUpdateListener(setCustomerInfo)` provides that listener.

**Offerings failure clears state, `isReady` always resolves.** `reloadOfferings`
catches, `setOfferings(null)` ("Clear so the paywall shows the retry state instead of
stale data"), and sets `isReady` in a `finally`. `PaywallProducts` renders a spinner
while `!isReady`, the product list when non-empty, and otherwise "Couldn't load plans.
Check your connection and try again." with a Retry button.

`SettingsView` offers "Restore lifetime purchase" only when `isRevenueCatConfigured`,
and `useSettingsActions.restore` reports "Purchases restored" / "Nothing to restore"
by checking the entitlement.

## Rationale
RevenueCat gives cross-platform receipt validation, entitlement bookkeeping and
restore for free and keeps the catalog server-side.

Checking the allowlist at only one boundary leaves either a purchase path or a render
path open, so both fail closed and a catalog mistake degrades to "nothing to buy" — a
screen that already exists and is tested. V13 covers the render side ("paywall
purchasable packages ∀ → …") and V14 the rest ("non-allowlisted RevenueCat package →
filtered + diagnostic; ⊥ render/purchase"), which is why the filter also emits a
`console.warn` diagnostic naming the package, product and category.

Binding to the uid is what makes a purchase survive a reinstall, and re-binding inside
`finishAccountMigration` means a resumed background switch also rebinds rather than
depending on a hook that may never mount — `SPEC.md` V8 lists "rebind RevenueCat" as a
step in the fixed migration order. `useRevenueCatIdentity.test.ts` has a case named
"re-binds when the uid changes in the switched-account path".

A mount-time customer-info read races the login and can overwrite authenticated
entitlement with the anonymous customer, silently un-Pro-ing a paying user — which is
exactly what the provider comment forbids.

## Alternatives Considered
- **Raw StoreKit / Play Billing** — rejected: hand-rolled receipt validation and restore
  for a solo-maintained app.
- **A no-hosted-state IAP library** — rejected: entitlement would have to be persisted and
  reconciled here, duplicating the store's write-path problems for money.
- **Trusting the dashboard configuration alone** — rejected: it is server-controlled and a
  store-rejection risk under §C8's "⊥ subscription products/copy/actions".
- **Allowlisting by package identifier** — rejected: that is a dashboard label, not a
  store-level fact; the check is on `product.identifier` plus `product.productCategory`.
- **Leaving purchases anonymous** — rejected: entitlement would not follow the account
  across reinstall or an account switch.
- **Keeping the last successful offering on error** — rejected: it risks presenting a
  stale, unpurchasable price.

## Outcomes
The provider remains the sole purchase and restore boundary. SIM-242 adds funnel telemetry around
its existing operations without changing the allowlist, account binding, entitlement refresh, or
`notePurchaseFlow()` lifecycle. See [Decision 032](032-purchase-funnel-telemetry.md).

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: One-time full-day unlock](../intent/feature-full-day-unlock.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Decision: One pure function decides which parts of the day are unlocked](012-window-gate-single-source-of-truth.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](008-durable-migration-journal-and-merge.md)
- [Pattern: Catalog allowlist enforced at both the render and the purchase boundary](../knowledge/patterns/product-allowlist-at-both-boundaries.md)
- [Pattern: Self-disabling config and pure gate modules](../knowledge/patterns/env-self-disable-config-module.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
- **Superseded in part**: 2026-11-04 by [decision 036](036-every-part-of-the-day-free.md). Nothing is sold; RevenueCat stays initialised and uid-bound, and the lifetime-only allowlist still governs any future offer.
