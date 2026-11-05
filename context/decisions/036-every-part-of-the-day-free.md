# Decision: Every part of the day is free, and the paid gate stays dormant

## Context
Simple Rituals 1.0 sold the afternoon and evening, and the packs marked `free: false`, as one
lifetime purchase (decisions 011 and 012). Morning was the free tier.

In its first months that sold nothing. RevenueCat (project `proj61bba0b6`) shows $0 revenue and
36 active users over the 28 days to 2026-11-04. PostHog (project 343174) shows people reaching
`locked_window_seen`, then `paywall_viewed`, then `purchase_cancelled`: the lock was seen, the offer
was read, and it was turned down.

Nick decided on 2026-11-04 (goodparts-je8r): "at this point i'd rather having ratings than
revenue, and i've made zero sales". Every part of the day becomes free. Paid features come back
only if daily active users grow, and then only as new features. Nothing that is free from this
change on is locked again.

The rating prompt (SIM-187, `src/review/reviewPrompt.ts`) asks after 7 kept days, on a window's
all-clear. Three open windows give three all-clears a day where there was one, so more chances
to ask.

## Decision
`src/config/windowAccess.ts` keeps its single gate (decision 012) and gains an explicit policy:

```ts
export const FREE_FOR_ALL: AccessPolicy = { paidWindows: new Set(), proPacksLocked: false };
export const FULL_DAY_PAID: AccessPolicy = { paidWindows: new Set(['afternoon', 'evening']), proPacksLocked: true };
export const ACCESS_POLICY: AccessPolicy = FREE_FOR_ALL;
```

- `isWindowUnlocked(window, isPro, rcConfigured, policy = ACCESS_POLICY)` opens any window the
  policy does not sell. Every surface already reads it: Today's locked state, the day picker's
  padlocks, the editor's window list, onboarding's windows, the Settings reminder rows, the
  reminder schedule, and day completion. None of them changes.
- `isProPack` and `isPackUnlocked` do the same for packs. The Plus and Rituals+ badges, the
  Rituals+ filter chip, the paywall on switching, and onboarding's starter packs follow them.
- `sellsUpgrade()` is false while the policy sells nothing. Settings then hides the upgrade card
  and the Purchases section with Restore. Nobody has bought, and a restore could open nothing.
- The sign-out confirmation drops "Your lifetime unlock returns when you sign in again or
  restore." The approved wording is kept in a comment beside the copy.

RevenueCat stays initialised and bound to the account uid (decision 011). The paywall, its
products, the purchase funnel and the restore flow stay in the tree. With `FREE_FOR_ALL`, no
surface can reach them. `FULL_DAY_PAID` is the 1.0 policy, and its tests still pin it, so a new
paid feature can return without rebuilding the gate.

### Reminders: opening a window does not add a nudge
A person who allowed reminders before this change agreed to the morning alone. That was the only
window ever scheduled for them. Their saved set nonetheless reads all on: onboarding has saved
every window as on since SIM-241, and the Settings rows for locked windows had no switch. Opening
the gate on that set would start two new daily notifications nobody asked for.

So the saved set's version marker moves from `'2'` to `'3'`. `getEnabledWindows` carries an
older set over once:

- A `'2'` set keeps its morning value, and afternoon and evening turn off.
- An unmarked 1.0.x set becomes morning only, which is what it was sent.
- No saved set, but onboarding finished: an older install whose setup was skipped, with nudges
  perhaps turned on later in Settings. It becomes morning only. Every way out of onboarding,
  skip and account restore included, now saves a set, so only an older install can be in this
  state.

The person turns afternoon or evening on in Settings, where every window now has a switch. An
unreadable or corrupt set, valid JSON that is not three booleans included, falls back to morning only for the same reason. A new install has no
saved set: onboarding previews all three times and saves all three on, with the new marker.

## Rationale
Keeping one gate and changing its policy is the smallest change. Every surface already defers
to the gate, so none of them can disagree with it. A boolean flag would have done the same today,
but a named policy keeps the 1.0 rules testable and readable as data. Bringing back a paid
feature then means writing a new policy, not finding call sites again.

Hiding Restore is safe because no account has an entitlement to restore. If one ever did, the
entitlement would still be read at launch by the RevenueCat provider. It would simply unlock
nothing that is not already open.

## Alternatives Considered
- **Delete RevenueCat and the paywall** — rejected: Nick wants paid features to be able to come
  back, and removing a native SDK changes the fingerprint. That would need a store build, not an
  OTA.
- **`return true` in `isWindowUnlocked`** — rejected: it loses the 1.0 rules and their tests, and
  leaves `isPro` meaningless at every call site.
- **Leave the saved reminder sets alone** — rejected: every existing install with nudges on would
  start getting an afternoon and an evening reminder on the day the update landed.
- **Carry over Pro buyers' afternoon and evening reminders** — not needed. RevenueCat has no
  buyers, and the carry-over runs before entitlement is known on a cold start.

## Outcomes
To be documented once the update has been live long enough to compare rating volume and daily
active users with the 28 days before it.

## Related
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md) (its morning-only tier is superseded here)
- [Decision: One pure function decides which parts of the day are unlocked](012-window-gate-single-source-of-truth.md) (the gate stands; its policy changes)
- [Decision: Reminders never fire for locked windows](026-reminders-never-fire-for-locked-windows.md)
- [Decision: Purchase funnel telemetry](032-purchase-funnel-telemetry.md)
- [Feature: One-time full-day unlock](../intent/feature-full-day-unlock.md)
- [Feature: Gentle nudges](../intent/feature-gentle-reminders.md)

## Status
- **Created**: 2026-11-04 (goodparts-je8r)
- **Status**: Accepted
- **Supersedes**: the morning-only free tier in decisions 011 and 012
