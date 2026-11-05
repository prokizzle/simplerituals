# Decision: Reminders never fire for a window the person cannot open

## Context

`useNudgesToggle` schedules the daily reminders with
`rescheduleWindowReminders(await getEnabledWindows())`. `getEnabledWindows()` reads
`simplerituals.enabledWindows` from AsyncStorage and falls back to `ALL_ON` —
`{ morning: true, afternoon: true, evening: true }` — on a missing key, an unparseable
value, or a storage error (`src/notifications/prefs.ts`).

Nothing in that path knows about entitlement. The window gate lives in
`isWindowUnlocked` (`src/config/windowAccess.ts`) and is consulted by the *feed*, but the
*scheduler* has never consulted it.

So a free user who turns on "Gentle nudges" is scheduled three reminders a day, and two of
them — 12:00 afternoon and 19:00 evening — announce windows that
`isWindowUnlocked('afternoon', false, true) === false` will refuse to open. Tapping the
notification lands on a locked window. That is the app interrupting someone twice a day to
advertise a purchase, which is precisely the behaviour the product was built against
([ADR 021](021-one-today-hero-no-picker.md)); the App Store description now says out loud
that reminders "make no sound and set no badge" and that nothing here chases you.

This was found while auditing the listing copy against the shipping source, not from a bug
report — there are no production users yet, so it has never actually fired at anyone.

## Decision

The scheduler intersects the saved window preferences with the entitlement gate before it
schedules anything. A pure `filterUnlockedWindows(enabled, isPro, rcConfigured)` lives in
`src/notifications/scheduler.ts` and delegates the per-window question to the existing
`isWindowUnlocked`, so the gate keeps exactly one definition.

`useNudgesToggle` reads `isPro` from `useRevenueCat()` and passes it through, and
re-schedules when `isPro` changes so an upgrade adds the afternoon and evening reminders
without the person having to toggle nudges off and on again.

## Rationale

**The gate is not duplicated.** `filterUnlockedWindows` calls `isWindowUnlocked` rather than
re-deriving "morning is free". `windowAccess.ts` states in its own comment that it is the
single source of truth for this, and a second copy in the notification layer would be the
thing that later drifts.

**The filter belongs at schedule time, not at delivery.** A local notification, once
scheduled, fires whether or not the app is running — there is no delivery-time hook that
could suppress it. The only moment the decision can be made is when it is scheduled.

**Direction of the dependency is `notifications → config`, which is allowed.** Putting the
helper in `windowAccess.ts` would have forced `config` to import `EnabledWindows` from
`notifications`, inverting the layering for no gain.

**`rcConfigured` is threaded rather than assumed.** `isWindowUnlocked` deliberately opens
every window when RevenueCat is unconfigured, so a free user is never trapped on a locked
window with no way to buy. Reminders must follow the same rule or a build with no RC keys
would schedule only the morning nudge while every window is actually open.

**Preferences are preserved, not rewritten.** The filter is applied on the way to the
scheduler; `simplerituals.enabledWindows` still stores what the person chose. Persisting the
filtered set instead would silently erase an evening preference at purchase time, so that
after upgrading they would have to re-enable a window they had already asked for.

## Alternatives Considered

- **Default `ALL_ON` to morning-only** — rejected. It changes the meaning of the stored
  preference for Pro users too, and the fallback exists to be permissive when storage fails.
  The problem is not the default, it is that entitlement was never consulted.
- **Filter inside `rescheduleWindowReminders`** — rejected. That function is a thin,
  entitlement-free wrapper over `expo-notifications`; giving it a purchase dependency makes
  it far harder to test and couples the OS layer to RevenueCat.
- **Hide the afternoon/evening toggles from free users entirely** — rejected as a bigger
  product change than the defect warrants. Someone may reasonably want to set an evening
  preference before buying; the preference is honoured the moment they do.
- **Leave it and rely on the paywall** — rejected. Two notifications a day pointing at a
  purchase is exactly the pattern this product's positioning rejects, and it would
  contradict shipped App Store copy.

## Outcomes

`filterUnlockedWindows` added to `src/notifications/scheduler.ts`. `useNudgesToggle` threads
`isPro` and `isRevenueCatConfigured` through the toggle path.

**Gating the toggle was not sufficient, and the first attempt shipped that hole.** `App.tsx`
also re-applied the saved preference on every launch —
`rescheduleWindowReminders(await getEnabledWindows())`, unfiltered. That effect sat *outside*
`RevenueCatProvider`, so it had no way to read `isPro` at all. The result: a free user's
schedule was corrected the moment they touched the toggle and then silently restored to all
three windows on the next cold start. Caught in review by Sentry Seer, not by the tests,
because nothing covered the launch path.

The fix is structural rather than another call to the filter. `useReminderSync`
(`src/notifications/useReminderSync.ts`) is now the single owner of the invariant — *while
nudges are on, the scheduled reminders are the saved windows intersected with the unlocked
ones* — and it is mounted via `<ReminderSync />` **inside** `RevenueCatProvider`, where
entitlement is readable. The launch effect is gone from `App.tsx`, and the entitlement-change
effect is gone from `useNudgesToggle`; both are the same invariant and now have one home.

The ordering is deliberate: on a cold start `isPro` is false until RevenueCat resolves, so the
first pass may schedule morning only and the second widens it. `rescheduleWindowReminders`
cancels before re-adding, so repeats are idempotent rather than additive. This can
under-schedule briefly; it can never over-schedule.

Tests assert the free case schedules morning only, the Pro case schedules all three, the
unconfigured-RevenueCat case schedules all three, and that an explicit `morning: false`
preference is still honoured (the filter only ever removes windows, never adds them).
`useReminderSync.test.ts` covers the launch path specifically, including the regression above,
and both hooks report a failed re-schedule through `reportHandledError` rather than swallowing
it ([ADR 023](023-report-handled-errors-to-sentry.md)).

**Lesson worth keeping:** a gate applied at the point of interaction is not a gate. Anything
that re-applies persisted state at launch has to consult the same gate, and if it cannot see
the input the gate needs, that is a placement problem — not a reason to leave it ungated.

## Related

- [Feature: Full-day unlock](../intent/feature-full-day-unlock.md)
- [Feature: Gentle reminders](../intent/feature-gentle-reminders.md)
- [Feature: Time-of-day windows](../intent/feature-time-of-day-windows.md)
- [Decision: One Today hero, no picker](021-one-today-hero-no-picker.md)

## Status
- **Created**: 2026-08-07 (Phase: Build)
- **Status**: Accepted
- **Amended**: 2026-11-04 by [decision 036](036-every-part-of-the-day-free.md). No window is locked now; saved sets from before it are carried over to morning only, once, so opening the day adds no reminder.
