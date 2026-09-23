# Monetization: Window Feature-Gate (Design — parked)

> **Status: PARKED.** Decided model, not yet scheduled. Build only after the free app (shipped in PR #30) shows real usage. When building, re-map the current code (TopBar / TimesScreen / feedSelectors change often) and expand this into a bite-sized task plan via superpowers:writing-plans.

**Goal:** Free download, single-page, guilt-free. The **morning** window is free and complete; a single one-time non-consumable unlock ("Simple Rituals Pro", reusing the existing entitlement) opens the **afternoon + evening** windows — "unlock your full day."

## Why this model (decision record)

- No separable *premium feature* exists — custom rituals and hero variants are already free, and the extra ritual sets were too thin to charge for. **Time-of-day windows are the one real, structural feature split** the product already has.
- Near-zero build: reuses the existing `isPro` / RevenueCat plumbing + one non-consumable product. No trial timer, no server trial-state, no App Store Guideline 3.1.1 trial nuance.
- Trade accepted: mild brand tension (paywalling the evening wind-down slightly cuts the "whole day resets / guilt-free" identity).
- Alternative considered + confirmed-viable, parked: **free trial → one-time unlock** (Apple Guideline 3.1.1 permits it via a Tier-0 "XX-day Trial" non-consumable + `trialStartedAt` in Firestore keyed to the Firebase uid + receipt `original_purchase_date` + DeviceCheck to defeat reinstall-reset). Switch to this if the window-gate underperforms.

## Free vs paid rules

| Capability | Free | Paid (Pro) |
|---|---|---|
| Morning rituals (view/complete/add/reorder) | ✅ | ✅ |
| Afternoon window | 🔒 (locked → paywall) | ✅ |
| Evening window | 🔒 (locked → paywall) | ✅ |
| Custom rituals, hero variants, calendar/history | ✅ (unchanged — never gate) | ✅ |

**Gotcha fix (required):** free tier keeps **morning always on** so a user never hits a hard wall at onboarding. Optionally let a free user preview one afternoon/evening ritual (a "taste") before the lock, to make the value legible. Never leave a free user with zero usable rituals.

## Code surfaces (verify against current code at build time)

- **`src/config/windowAccess.ts` (new):** `isWindowUnlocked(window: TimeOfDay, isPro: boolean): boolean` → `window === 'morning' || isPro`. Pure, unit-tested. Single source of truth for the gate.
- **`src/data/rituals.ts`:** `TimeOfDay = 'morning' | 'afternoon' | 'evening'`, `TIMES`, rituals carry `t: TimeOfDay`. No change; consumed by the helper.
- **TopBar segment switcher** (`timeSegment` / `onSegmentChange`): render afternoon/evening segments with a lock affordance when `!isPro`; tapping a locked segment opens `PaywallView` instead of switching. Keep morning always selectable.
- **`useTodayFeed` / `feedSelectors`:** if a free user is on a locked segment (e.g. via deep link/default), render an "unlock your full day" prompt instead of the ritual list. Guard the default `timeSegment` so a free user lands on morning.
- **Onboarding `TimesScreen`** (`enabledWindows` toggles, `WINDOW_OPTIONS`): morning enabled + free; afternoon/evening show a lock/"unlock" hint for free users; don't let onboarding enable a locked window's rituals as if free.
- **`PaywallView`:** repurpose to a single "Unlock your full day" card (afternoon + evening) + Restore, one non-consumable package (`offerings[0]`). Reuse `useRevenueCat().purchasePackage` / `restorePurchases` and the `Simple Rituals Pro` entitlement.
- **`SettingsView` premium card:** relabel to "Unlock your full day — one-time"; hidden when `isPro`.
- **`AddRitualSheet`:** a free user may still add rituals; adding an afternoon/evening ritual is allowed but its window stays locked until unlock (or block the time picker's non-morning options for free users — decide at build; the softer option is to allow authoring but gate viewing).

## Store config (out of band)

- App = **Free** in App Store Connect.
- One **non-consumable** IAP (e.g. `com.feelingmindful.simplerituals.pro`, ~$4.99) attached to the existing **`Simple Rituals Pro`** entitlement as the single package in the current RevenueCat offering.
- `EXPO_PUBLIC_RC_IOS_KEY` set in EAS env (RevenueCat self-disables without it — with RC off, everything must fall back to free/unlocked-morning gracefully; the paywall affordance hides).

## Testables at build

- `windowAccess.isWindowUnlocked` truth table (morning always; afternoon/evening ↔ isPro).
- Free user default lands on morning; locked segment renders the unlock prompt, not rituals.
- `isPro` true → all three windows accessible; Restore re-grants after reinstall.
- RC-unconfigured → app runs, morning works, paywall hidden.

## Open questions to resolve at build

- Author-but-gate vs block-non-morning-in-AddRitualSheet for free users (recommend author-but-gate — gentler, less surprising).
- Whether to give a one-ritual "taste" of afternoon/evening before the lock (recommend yes — makes the paid value concrete).
- Exact price (research sweet spot ~$3.99–4.99; avoid $0.99 which reads "disposable").
