# Decision: One pure function decides which parts of the day are unlocked

## Context
The morning-free / afternoon-and-evening-paid rule is consulted from at least four
places:

- the day screen's locked state — `TodayTab` computes `unlocked` and renders
  `LockedWindowState` when false;
- the window picker's padlocks — `TopBar` computes `locked` per segment and renders a
  lock glyph;
- the ritual editor's list of offerable windows — `TodayTab` builds `availableWindows`
  from the same rule and passes it to `AddRitualSheet`;
- onboarding's starter-list filter — `OnboardingView` builds `availableWindows` and
  `availablePacks` the same way.

Duplicating the condition guarantees the surfaces eventually disagree — a padlock over
a window whose content is visible, or an editor offering a window the feed locks.

## Decision
`src/config/windowAccess.ts` is the only expression of the rule:

```ts
export function isWindowUnlocked(
  window: TimeOfDay,
  isPro: boolean,
  rcConfigured = true,
): boolean {
  return window === 'morning' || isPro || !rcConfigured;
}
```

The module imports only types (`TimeOfDay`, `Pack`), so it is unit-testable without a
provider. Every call site passes the live entitlement from the purchase context and
the purchase-capability boolean: `isWindowUnlocked(timeSegment, isPro,
isRevenueCatConfigured)`.

Composite helpers compose it rather than reimplementing it:

```ts
export function getAvailableOnboardingPacks(packs, enabledWindows, isPro, rcConfigured) {
  return packs.filter((pack) =>
    pack.free
    && enabledWindows.has(pack.tone)
    && isWindowUnlocked(pack.tone, isPro, rcConfigured));
}
```

The capability parameter defaults to `true` so a caller who forgets it fails closed
(locked), while opening everything requires an explicit `false` from a caller that has
actually checked `isRevenueCatConfigured`. `windowAccess.test.ts` pins both halves:
"opens fully when RevenueCat is unconfigured (no dead end)" and "defaults rcConfigured
to true (afternoon stays locked for free)".

## Rationale
A three-argument pure function is impossible to drift and makes the escape-hatch
policy — no purchase path means no lock — a property of the rule itself rather than
something each screen must remember. The file's own docstring states it: "When
RevenueCat is unconfigured, everything opens so a free user is never trapped on a
locked window with no way to purchase."

Locking windows in a build that cannot transact would create an unresolvable dead end
where the app is simultaneously unusable and unpayable. That build state is reachable:
`isRevenueCatConfigured` is `false` whenever `EXPO_PUBLIC_RC_IOS_KEY` /
`EXPO_PUBLIC_RC_ANDROID_KEY` is unset (Decision 014), which is the default for local
development and CI.

## Alternatives Considered
- **A method on the purchase context** — rejected: it couples a pure rule to React
  context and makes it untestable without mounting a provider, where today
  `windowAccess.test.ts` calls the function directly.
- **Inlining the condition at each site** — rejected: four copies to keep in sync, and
  the `!rcConfigured` escape hatch would certainly be forgotten in one of them.
- **Keeping windows locked when purchasing is unavailable** — rejected: a dead end for the
  user, with a paywall that cannot complete.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Morning, afternoon and evening windows](../intent/feature-time-of-day-windows.md)
- [Feature: One-time full-day unlock](../intent/feature-full-day-unlock.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md)
- [Pattern: Self-disabling config and pure gate modules](../knowledge/patterns/env-self-disable-config-module.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
- **Amended**: 2026-11-04 by [decision 036](036-every-part-of-the-day-free.md). The gate stays the single source of truth; it now reads an `AccessPolicy`, and the shipped policy opens every window.
