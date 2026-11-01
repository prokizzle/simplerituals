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

## Related

- [Project Intent](../intent/project-intent.md)
- [Decision: Track the purchase funnel with RevenueCat impressions and scrubbed Sentry logs](032-purchase-funnel-telemetry.md)
- [Decision: Configuration self-disables its feature](014-env-and-build-config-self-disable.md)
- [Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md)

## Status

- **Created**: 2026-11-01 (Implementation)
- **Status**: Accepted
