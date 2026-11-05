# Feature: One-time full-day unlock

> **Dormant since 2026-11-04 (goodparts-je8r, [decision 036](../decisions/036-every-part-of-the-day-free.md)).** Every part of the day and every pack is free for everyone. No lock, padlock, upgrade card, Restore row or purchase screen can be reached. The purchase code stays in the app, unreachable, so paid features can return. If they do, they return only as new features: nothing free today is locked again. The criteria below describe the 1.0 offer and apply only if a paid policy is switched back on.

## What
Morning is always free. The afternoon and evening are locked until a single one-time purchase called Lifetime: a locked part of the day shows its name, a one-line taste of what it is for, an "Unlock your full day" action and the reassurance "One-time purchase. Morning stays free.", and locked parts carry a small padlock in the day picker. The purchase screen states plainly that it is a one-time charge with lifetime access that can be restored on a new device, lists what unlocking gives, and adapts its headline to wherever the person came from. There is no subscription, renewal, trial or plan management anywhere in the app. A previous purchase can always be restored, from the purchase screen and from settings, and the unlock follows the person's account rather than the phone.

## Why
A single lifetime price is the clearest possible offer for a small habit app — pay once, own it, never think about it again — and it matches the product's calm character while removing the churn anxiety and ongoing billing obligations of a subscription. Leaving morning permanently free gives a genuinely useful free tier and lets someone form the habit before being asked to pay, while making the paid upgrade one concrete promise rather than a vague bundle. A lifetime purchase that vanished on reinstall would feel like theft, and a paywall that answers the exact question the person just had converts better than a generic upsell.

## Acceptance Criteria
- [ ] Morning is usable with or without the purchase; afternoon and evening are locked until it is made and unlock immediately once it is.
- [ ] A locked part of the day shows its name, its one-line description, an unlock action and the note that the purchase is one-time and morning stays free; locked parts are marked with a padlock but can still be selected and previewed.
- [ ] Adding a ritual from a locked part of the day opens the purchase offer instead of the ritual form, and the ritual editor only offers parts of the day the person can currently use.
- [ ] The purchase screen offers exactly one thing to buy, labelled Lifetime, with its localised price and an "Unlock" action, and its legal copy describes a one-time charge to the store account with lifetime access and restore on a new device — never anything that automatically renews.
- [ ] No screen anywhere offers a subscription, renewal, free trial or manage-subscription action, and an offer that is not the exact lifetime product can neither be shown nor purchased.
- [ ] The headline, subheading and benefit list match where the person came from: unlocking the full day from a locked part of the day or the settings card, and the general pitch otherwise.
- [ ] A loading indicator shows while prices load; if they cannot be loaded the screen says so plainly and offers a Retry, showing a retrying state, and never leaves a previously loaded offer on screen.
- [ ] A completed purchase closes the offer and unlocks the previously locked parts of the day; a cancelled purchase shows no error; a failed purchase explains itself and leaves the person able to retry.
- [ ] Restore is available from the purchase screen header and from settings; a success reports lifetime access is active again and closes the offer, finding nothing reports no previous purchase without implying an error, and a failure leaves the person able to try again.
- [ ] After signing into an existing account the unlock follows that account rather than staying with the previous anonymous one.
- [ ] When purchasing is unavailable in this build, every part of the day is open and the restore row and upgrade card are hidden entirely, so nobody is stranded on a lock they have no way to remove.

## Related
- [Project Intent](project-intent.md)
- [Decision: Lifetime-Only Purchase Bound to the Account](../decisions/011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Purchase funnel telemetry](../decisions/032-purchase-funnel-telemetry.md)
- [Decision: One Source of Truth for the Window Gate](../decisions/012-window-gate-single-source-of-truth.md)
- [Decision: Self-Disabling Configuration and Release Preflight](../decisions/014-env-and-build-config-self-disable.md)
- [Pattern: Self-Disabling Config and Pure Gate Modules](../knowledge/patterns/env-self-disable-config-module.md)
- [Pattern: Catalog Allowlist at Both Boundaries](../knowledge/patterns/product-allowlist-at-both-boundaries.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Dormant (decision 036); the paid policy is kept but not shipped
- **Note**: Extracted from the shipped locked-window state, purchase screen, window gate and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
