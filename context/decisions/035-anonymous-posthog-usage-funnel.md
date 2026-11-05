# Decision: An anonymous PostHog usage funnel, with a fixed event and property allowlist

## Context

By 2026-11-01 Simple Rituals had 22 downloads and no sales, and nothing showed where people stop.
The Sentry purchase-funnel logs (decision 032) cover only the paywall and the purchase itself:
in 90 days they recorded two paywall views, neither from a locked window. They cannot say whether
people finish setup, check off a ritual, come back the next day, or ever reach a locked part of
the day. Nick decided on 2026-11-01 to add PostHog, anonymously, to answer that (goodparts-5i4).

The app's privacy promise still holds: a ritual name, note or anything typed must never leave the
device as telemetry, and the app has no account identity worth tying usage to. The App Store
privacy label said no data was collected; it now has to declare usage data that is not linked to
the person.

## Decision

Add `posthog-react-native` to this app only, pinned exactly to the version GoodParts already
locks, and drive it from `src/analytics/`:

- **Anonymous, with no person profiles.** `personProfiles: 'never'` and the app never calls
  `identify`, `alias` or `register` with the Firebase uid or any other account value. PostHog's own
  random install id groups one install's events for the funnel. Nothing ties that id to an
  account.
- **Only allowlisted events, with allowlisted properties.** `src/analytics/analyticsEvents.ts` names
  each event and the properties it may carry, each restricted to a fixed set of values or to a small
  integer: the part of the day, the onboarding step name, the paywall trigger, the count of rituals
  done. Before anything is sent, the client drops an unknown event and every property outside its
  allowlist. No string a person typed can be expressed.
- **Everything else the SDK can collect is off.** No autocapture, session replay, app lifecycle
  events, exception capture, feature flags, remote config, surveys, GeoIP enrichment or default
  person properties. `customAppProperties` keeps only the OS name and the app version, and
  `before_send` is the last check: it drops the SDK's own events and cuts each funnel event to its
  allowlisted properties plus the keys PostHog needs to ingest it, so the device name, locale,
  timezone, session id and any `$ip` the SDK adds after capture never leave, nor `$set`/`$set_once`.
- **An open is a return after at least 30 seconds away.** Android reports the Play Billing sheet and
  permission dialogs as backgrounding the app; those trips are not counted as `app_opened`. Each
  reminder tap is cleared from Expo's last-response cache once counted, so a JS reload (an OTA
  restart included) does not count it again.
- **Today waits for the entitlement.** `locked_window_seen` and `day_completed` send nothing until
  RevenueCat has customer info, since a cold start reports a Pro user as free. A completion is
  judged by day as well as state, so a toggle that rolls past midnight still counts.
- **Self-disabling, like every other integration (decision 014).** The client exists only when
  `EXPO_PUBLIC_POSTHOG_KEY` is set (host: `EXPO_PUBLIC_POSTHOG_HOST`, default the US cloud). Without
  a key, nothing is built, nothing is queued, and every call is a no-op.
- **Telemetry never changes behaviour.** Every call is synchronous to the caller, swallows its own
  errors, and is fire-and-forget. A failure to build the client or to send is invisible to the UI.

The Sentry funnel logs and the RevenueCat impression stay as they are. PostHog adds the steps
before and around them; it does not replace them.

The app has no analytics opt-out setting. If one is added, it must stop the client (`optOut`) before
the next event.

## Rationale

A funnel needs every step from first launch to purchase, keyed to one install. Sentry logs are
sampled with the rest of the error pipeline and are not a product analytics store. PostHog groups
an install's events without an identity, and its funnels and retention answer the question
directly. An allowlist in code, rather than a scrubber on free-form properties, means the privacy
property holds by construction: there is no field a ritual name could be put into.

## Alternatives Considered

- **Keep decision 032's position and extend the Sentry logs** — rejected; Sentry has no funnels or
  retention, and widening its log allowlist to usage events mixes product analytics into the error
  pipeline.
- **Identify with the Firebase uid** — rejected; it would link usage to an account and change the
  privacy label to "linked to you", for no answer the funnel needs.
- **PostHog autocapture** — rejected; it reads touchable labels and screen names, which include
  ritual names.
- **A newer SDK release** — rejected for now; the version GoodParts already locks has passed review
  here, and the newest was two days old.

This decision supersedes the "PostHog or another analytics SDK — rejected" alternative in
[decision 032](032-purchase-funnel-telemetry.md). The rest of 032 stands.

## Outcomes

Implemented in `src/analytics/`: `analyticsEvents.ts` (the allowlist), `posthogOptions.ts` (env and
SDK options), `analytics.ts` (the client and `track`), and three hooks that place the events:
`useAppUsageTelemetry` (App: `app_opened`, `notification_opened`), `useOnboardingStepTelemetry`
(OnboardingView) and `useTodayTelemetry` (TodayTab: `locked_window_seen`, `day_completed`, with
`dayCompletion.ts`). `ritual_completed` is sent from the store's toggle, and the paywall and
purchase events from `src/revenuecat/purchaseFunnel.ts`, beside the Sentry logs. The store reports
`purchase_failed` and `purchase_pending` as well as the three the bead named, since they are steps
of the same funnel.

`posthog-react-native` 4.81.2 is pure JavaScript: no native module, no config plugin, and it stores
its queue in the AsyncStorage the app already has. The fingerprint therefore does not move (iOS
`4cd97e43`, Android `80b1354a`, the same as main). **That makes an OTA technically possible, and it
must not be used for this.** The funnel collects new data, so it ships in a store build, after the
App Store privacy label and the privacy policy declare it (AGENTS.md, "Before a store build").
Until `EXPO_PUBLIC_POSTHOG_KEY` is set for an environment, every build and update on it sends
nothing.

`vitest.setup.ts` stubs the SDK globally, as it does Sentry, because it loads Expo's runtime and
cannot be imported under jsdom.

**2026-11-04, usage beyond the purchase funnel (goodparts-1fnw).** The person asked for usage
data, so Simple Rituals can stay free and the data can show what people use. The allowlist grows
under the same rules: anonymous, no `identify`, every property a fixed value, a yes/no or a small
capped integer, and nothing a person typed. Added:

- `ritual_added` `{window, tier, source}`, `ritual_edited` `{window, tier}`, `ritual_deleted`
  `{window, tier}`, `ritual_moved` `{from_window, to_window}`, all sent from the store only once
  the write saved. `source` is `custom` today; a pack replaces the whole set and reports
  `pack_adopted` `{pack_id}` instead, with `pack_id` limited to the ids in `src/data/packs.ts`.
- `ritual_skipped` `{window, tier}` for a tap on the hero's Skip, and `ritual_postponed`
  `{window, tier}` once that new order saved. The hero is the only postpone path, so the pair
  reads as attempts versus saves. `ritual_uncompleted` `{window}` is the undo of a completion.
  `ritual_completed` gains `tier`.
- `screen_viewed` `{screen}`: today, settings, calendar, editor, library or stats, each sent when
  it opens. The calendar and the editor count themselves (`DaysSheet`, `AddRitualSheet`), because
  Settings and onboarding open their own copies.
- `notification_permission` `{result}`: granted or denied, only when the system prompt was shown,
  or skipped for "Not now" on onboarding's reminder step. `reminders_changed` `{enabled, window}`
  for a Settings switch that took, with `window: all` for "Gentle nudges".
- `review_prompt_requested` when the app asks for a rating (the OS decides whether a sheet
  shows), `account_linked` `{provider}` for an Apple or Google sign-in that landed, and
  `account_deleted`.
- `daily_snapshot`, once per install per day on the first open with the library loaded: twelve
  counts (`morning_must` … `evening_wont`), plus `days_since_install` in buckets (0, 1-6, 7-13,
  14-29, 30-89, 90+).
  - The hook is mounted in App, so a phone still in onboarding is counted and dated from its
    first open.
  - The install is dated from the earlier of the day this code first ran and the earliest
    completion on record, so people who updated are not counted as new. That earlier day is
    saved as the baseline, so the install's age never goes backwards.
  - Nothing is sent after a failed library read, so the retry that succeeds sends that day.
  - Nothing is sent while the library is empty. Offline, Firestore's memory cache answers a cold
    start with an empty library and no error, which looks like a new install; `app_opened`
    already counts installs that keep no ritual yet.
  - The two day stamps (`src/analytics/installStamps.ts`) survive the storage clear on sign-out
    and deletion. They describe the phone, not the account.
- Every event carries `build_channel`: production, preview or development, from the EAS Update
  channel that eas.json sets per profile. A Metro bundle, or a missing or unknown channel, counts
  as development. It names a kind of build, never a device or account.

The privacy label does not change. Every new event is "Usage Data, product interaction, not linked
to you", the category the label already declares, and the policy's "anonymous product-usage events
… never include ritual names or anything you type" still describes all of them. The fingerprint
is unchanged (iOS `4cd97e43`, Android `80b1354a`), and so is the AsyncStorage the snapshot uses to
remember its day. The funnel has already shipped under the label, so this ships by OTA.

## Related

- [Project Intent](../intent/project-intent.md)
- [Decision: Track the purchase funnel with RevenueCat impressions and scrubbed Sentry logs](032-purchase-funnel-telemetry.md)
- [Decision: Configuration self-disables its feature](014-env-and-build-config-self-disable.md)
- [Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md)

## Status

- **Created**: 2026-11-01 (Implementation)
- **Status**: Accepted
