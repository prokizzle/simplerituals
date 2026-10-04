# Decision: Track the purchase funnel with RevenueCat impressions and scrubbed Sentry logs

## Context

The lifetime purchase funnel needs a paywall impression that RevenueCat can include in its
conversion charts, plus explicit events for purchase and restore attempts. The app already uses
RevenueCat and Sentry, but Sentry is guarded by a privacy contract: its event and breadcrumb
payloads must pass through the content scrubber, and Sentry calls live in `src/observability/`.
The app must never send a ritual name, note, uid, or other user-entered value with these events.

## Decision

Call RevenueCat's `trackCustomPaywallImpression` once whenever the custom paywall becomes visible.
Send purchase-funnel lifecycle events with Sentry's structured logger. Enable Sentry Logs only when
the configured DSN initializes Sentry, and route logs through `beforeSendLog` with a strict event
and attribute allowlist. The allowed properties are the paywall trigger, RevenueCat error code, and
restore entitlement result. Unknown log messages and all other attributes are dropped.

Track purchase start, completion, failure, pending, and cancellation separately; track restore
start, completion with `entitled`, and failure. Telemetry errors must not change purchase or restore
behaviour. No analytics dependency or native configuration change is introduced.

## Rationale

RevenueCat's impression API makes the paywall visible to its existing analytics without replacing
the native purchase flow. Sentry Logs are already available in the app's Sentry SDK, so they can
record the explicit lifecycle events without another vendor or package. A dedicated log filter
preserves the existing privacy boundary instead of letting structured logs bypass the event
scrubber.

## Alternatives Considered

- **PostHog or another analytics SDK** — rejected; it adds a new dependency and another recipient
  of purchase and app-usage data.
- **Use only Sentry events** — rejected; RevenueCat would still have no custom-paywall impression
  to use in its paywall and conversion charts.
- **Use `enableLogs` without `beforeSendLog`** — rejected; logs are a separate capture path from
  `beforeSend`, so the existing event scrubber alone does not protect them.

## Outcomes

Implemented in `src/revenuecat/purchaseFunnel.ts` and `src/observability/sentry.ts`. Each visible
paywall presentation records one RevenueCat custom impression and one Sentry funnel log. Purchase
and restore lifecycle states are recorded while preserving thrown RevenueCat errors and the
provider's `notePurchaseFlow()` `finally` behavior. `beforeSendLog` keeps only the named funnel
events and the trigger, numeric/string error code, or entitlement boolean each event permits.
Typecheck and the full app test/coverage and lint checks are the verification gate for this change.
No dependencies or native configuration changed; iOS and Android fingerprints remain
`37a1a39038cdd8c20b7613b2df579c49a2515dbe` and `dcf3674669c0d152568825c4b1eb4b6e2f0a5467`.

## Related

- [Project Intent](../intent/project-intent.md)
- [Feature: One-time full-day unlock](../intent/feature-full-day-unlock.md)
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md)
- [Decision: Content never reaches Sentry](023-report-handled-errors-to-sentry.md)

## Status

- **Created**: 2026-10-04 (Implementation)
- **Status**: Accepted
