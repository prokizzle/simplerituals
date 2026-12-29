# Decision: Reminders are on-device only, replaced wholesale, with a switch that reports the OS state

## Context
This app shares a Firebase project with a completely different product.
`AGENTS.md` records the trap: "the former backend repo (archived) is a different app
(IFS journaling) sharing `goodparts-prod`. Its ritual-reminder Cloud Functions read a
schema this app does NOT write." Close enough to look reusable, and wrong to connect.

Separately, the enabled-window set changes from three places — onboarding's
`handleRequestNotifications`, the settings switch, and the launch re-sync in
`App.tsx` — and any incremental update scheme has to track OS notification
identifiers across restarts and reinstalls. Enabling also involves a permission prompt
that can be denied or left open for seconds.

## Decision
All reminders are local `expo-notifications` schedules created on the device. No push
tokens are registered and no reminder state is written to any backend. `SPEC.md` §C5:
"Reminders 100% on-device via `src/notifications/scheduler.ts`; ⊥ shared backend push";
`AGENTS.md` states the same as an explicit **Decision**.

**One mutation, full replacement.**

```ts
export async function rescheduleWindowReminders(enabled: EnabledWindows): Promise<void> {
  await ensureAndroidChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of buildWindowReminders(enabled)) {
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: r.hour, minute: r.minute, channelId: 'reminders',
      },
    });
  }
}
```

`buildWindowReminders` is pure: it filters the windows and maps each to
`WINDOW_START[w]` — `morning 06:00`, `afternoon 12:00`, `evening 19:00` — with
`TIMES[w].label` as title and `TIMES[w].copy` as body. A module-level
`Notifications.setNotificationHandler` presents them as banner and list with
`shouldPlaySound: false` and `shouldSetBadge: false` ("Reminders are quiet by
default").

**Preferences live in device storage, failing soft.** `src/notifications/prefs.ts`
uses two keys — `simplerituals.notificationsEnabled` and
`simplerituals.enabledWindows` — and wraps every read and write in try/catch with safe
defaults: the master switch falls back to `false`, the window set to
`ALL_ON = { morning: true, afternoon: true, evening: true }`.

**The toggle reports the OS, it does not promise it.** `useNudgesToggle` advances
state only after the underlying operation resolves:

```ts
await cancelAllReminders();
setNudges(false);
await setNotificationsEnabled(false);
```

and on the enable path requests permission first, then schedules, then flips — "Only
mark enabled once scheduling actually succeeds, so the toggle never claims reminders
are on while none are scheduled." An `interacted` ref stops a slow mount-read from
overwriting a user tap; an `inFlight` ref drops overlapping runs from rapid taps.
`ensureNotificationPermission` short-circuits a permanent denial (`if
(!current.canAskAgain) return false;`) and the hook then directs the person to device
settings: "Enable notifications for SimpleRituals in your device settings to get
gentle nudges."

`App.tsx` re-syncs on launch, best-effort: if `getNotificationsEnabled()` it calls
`rescheduleWindowReminders(await getEnabledWindows())`, with the failure logged and
ignored ("a failure here is non-fatal (reminders re-sync on next change)").
`cancelAllReminders()` is also the first step of `clearLocalData` during account
deletion.

## Rationale
Local scheduling needs no server, works offline, needs no push certificate or token
lifecycle, and keeps reminder times off the network entirely — which suits reminders
that are fixed times with no per-user content (the copy comes from the static `TIMES`
table).

Full replacement makes the OS state a pure function of the preference so it cannot
drift, and the pure `buildWindowReminders` is what lets the schedule be tested without
mocking the notification surface — `scheduler.test.ts` asserts both the pure output
("returns one reminder per enabled window at its start time") and the effect ("cancels
existing reminders then schedules a daily trigger per enabled window").

Preferences are per-device by nature — the same account on two phones should be able
to differ — and failing soft means a storage error can only ever produce fewer
notifications, never a surprise burst.

This is the one feature that reaches out unprompted, so a switch that disagrees with
the phone is the fastest way to get the app's notifications disabled at OS level.
Ordering state after the effect makes the displayed value an observation rather than a
promise, which is why both branches carry that comment.

## Alternatives Considered
- **Reuse the sibling product's reminder Cloud Functions** — rejected: incompatible
  schema and cross-product coupling; `AGENTS.md` says "Don't wire this app to that
  backend."
- **Add push for this app** — rejected: an unnecessary token lifecycle and a second
  source of truth for something that is a fixed daily time.
- **Diff and patch scheduled notifications** — rejected: it needs a durable mapping of OS
  notification identifiers, which drifts on reinstall.
- **Per-ritual reminders** — rejected: it turns a calm nudge into a nagging task list;
  the schedule is one notification per *window*.
- **Sync preferences to the backend** — rejected: a per-device concern, and it would gate
  reminders behind auth on cold start, where today `App.tsx` re-syncs without a uid.
- **Optimistic toggle with rollback** — rejected: it visibly lies while an OS permission
  dialog is still open.

## Outcomes
`cancelAllReminders()` joins the same module-level schedule chain as replacement
operations. A disable or account deletion therefore cannot finish before an
already-running reschedule and leave its reminders active afterward.

"Reports the OS state" also covers the moments before the state is known (goodparts-hx1,
2026-10-31). `useNudgesToggle` exposes `loaded`, false until `getNotificationsEnabled()` resolves,
and `toggleNudges` ignores a tap before it: the Settings row is disabled until then, so the
placeholder `false` can never be acted on. The `interacted` ref went with it, since no tap can now
precede the read. The per-window rows take the master value as `nudgesOn`; while it is off they are
disabled and captioned "These apply once Gentle nudges is on.", because the saved window set is a
preference, not a schedule, and the switches had been reading it as one.

The denied alert offers `Open Settings` (`Linking.openSettings()`) and `Not now` instead of a
dead-end OK (goodparts-n8y, 2026-10-31). Leaving for settings arms a ref; the hook's `AppState`
listener, on the next `active`, reads the OS state through `hasNotificationPermission()` (a read,
never a request, so the one-prompt rule holds) and, if granted, runs the same schedule-then-flip
path a tap would, under the reminder lock. Not granted leaves the switch off with no further
alert. The switch still reports the OS, it never promises it: it moves only after the reschedule
resolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Gentle nudges](../intent/feature-gentle-reminders.md)
- [Feature: Permanent account deletion](../intent/feature-permanent-account-deletion.md)
- [Decision: Account deletion as an ordered state machine with injected side effects](009-provider-aware-deletion-state-machine.md)
- [Decision: Setup leads with the person's own ritual, and guards the destructive starter-list write twice](015-onboarding-custom-first-with-destructive-guard.md)
- [Decision: Expo SDK 57 / React Native / TypeScript stack with generated native projects](001-expo-react-native-typescript-stack.md)
- [Pattern: Hooks that own screen state, busy state, and effect-following toggles](../knowledge/patterns/async-state-hook.md)
- [Pattern: Hoisted module mocks for backends, native modules, hooks and build scripts](../knowledge/patterns/hoisted-module-mock-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
