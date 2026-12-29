# Decision: Handled failures are reported, not just logged

## Context

Sentry was wired up — `App.tsx` calls `Sentry.init` whenever `EXPO_PUBLIC_SENTRY_DSN`
is set, and it is set in the EAS `production` environment — but it only ever received
what crashed the app outright.

Nothing in this app crashes. Every enabled path catches its own failure and either rolls
back optimistically-applied state or surfaces a message, per
[Decision: Optimistic store state and derived reads](004-optimistic-store-state-and-derived-reads.md). The
catch blocks ended in `console.error`, which is invisible in a release build. So the
failures that matter most — a purchase that never completes, a deletion that silently
does not, a ritual that vanishes on next launch — produced no signal at all.

Thirteen such sites existed across the store, RevenueCat, Firebase auth and startup.

## Decision

Route handled failures through one helper, `src/utils/reportHandledError.ts`, which keeps
the `console.error` call **and** adds `Sentry.captureException`.

```ts
export function reportHandledError(
  message: string,
  cause: unknown,
  context?: Record<string, unknown>,
  scope?: ReportScope,
): void {
  console.error(message, cause);
  const error = cause instanceof Error ? cause : new Error(message);
  Sentry.captureException(error, {
    extra: { message, ...(cause instanceof Error ? {} : { cause }), ...context },
    ...scope,
  });
}
```

## Rationale

**One helper, not thirteen `captureException` calls.** The alternative spreads a Sentry
import across eight files and makes the reporting policy — what gets attached, how a
non-Error cause is handled — a per-site decision. Here it is one testable unit, which
matches the file-size and cohesion rules in
[Decision: ESLint size limits and extraction](019-eslint-size-limits-and-extraction.md).

**The console call stays.** It is what makes these visible during local development, where
no DSN is configured. `Sentry.captureException` is a no-op until `Sentry.init` runs, so the
helper is safe to call unconditionally.

**Non-`Error` causes are still reported.** React Native rejects with bare strings in
places; dropping those would hide exactly the failures that are hardest to reproduce.

**The name deliberately avoids `reportError`.** `reportError` is a **DOM global** in
TypeScript's `lib.dom` with arity 1. A file that used it without importing the local helper
would type-check clean and silently call the global instead — reporting nothing. That is
the same class of silent failure this ADR exists to remove, and it was hit for real during
implementation: four files compiled against the global before the rename.

**Reported once, not per render or per item.** `App.tsx` reports a font failure from a
`useEffect` keyed on `fontError` rather than the render body, because `fontError` stays set
for the life of the mount. `filterLifetimePackages` reports only when the allowlist rejects
*every* package — rejecting some is normal, rejecting all means the paywall renders with
nothing to buy and is the actual revenue failure.

## Alternatives Considered

- **Call `Sentry.captureException` directly at each site** — rejected. Thirteen import sites
  and thirteen independent choices about payload shape, with no unit to test.
- **A React error boundary** — rejected. It catches what propagates; nothing here does. The
  whole problem is that these paths handle their own errors correctly.
- **Report the `src/supabase/*` catch sites too** — deliberately skipped. That backend ships
  flag-off ([ADR 007](007-firebase-ships-supabase-gated-off.md)); the code does not execute,
  so reporting from it would be noise.
- **Report every `console.warn`** — rejected. `revenuecat/config.ts` warning about a missing
  key is an expected self-disable, not a failure.

## Outcomes

Thirteen sites reached the helper when this ADR landed. `vitest.setup.ts` stubs `@sentry/react-native` globally, because
it pulls in native modules that do not resolve under jsdom and any file touching a catch
path imports it transitively. Suite: 522 tests across 85 files.

2026-09-26 (SIM-213): the account-deletion catch paths now report too. They use
`src/firebase/reportDeletionFailure.ts`, which builds a fresh `DeletionFailure`
from the last non-terminal deletion stage plus sanitized diagnostics
(allowlisted code and runtime error type only), so a revoke outage, a failed
Google reauthentication, an unsupported-provider refusal, or a failed remote
delete appears in Sentry without forwarding tokens, emails, account ids, or raw
error messages.

**Source maps now upload.** `SENTRY_DISABLE_AUTO_UPLOAD: "true"` has been removed from the
`production` profile in `eas.json`. It remains on `development` and `preview`, where it
exists so local builds do not fail — copying it to `production` was the original mistake,
and it meant every release stack trace would have arrived minified and unreadable.

The flag could only be removed once `SENTRY_AUTH_TOKEN` existed: without it the upload phase
fails the build outright with `xcodebuild` exit 65, after compiling everything. It is now an
account-scoped EAS secret (builder-only, never readable in a UI), linked to this project and
visible at project scope for the `production` environment alongside `SENTRY_ORG` and
`SENTRY_PROJECT`. Both halves of this ADR — reports being sent, and those reports being
legible — are therefore in place.

**Removing the flag was necessary but not sufficient.** Build 21 was cut with the flag off
and `SENTRY_AUTH_TOKEN` present, and it succeeded — but pulling `main.jsbundle` out of the
resulting IPA showed **no Sentry debug ID**. The only UUIDs in the bundle were RFC 4122
namespace constants from a uuid library, and the single `_sentryDebugIds` hit was the SDK's
property name sitting in Hermes' string table, not an injected value.

The cause was a missing `metro.config.js`. The repo used Expo's default Metro config, which
has no Sentry serializer, so no debug ID was ever stamped into the bundle — and an uploaded
source map has nothing to match against without one. The build still succeeds and events
still arrive, which is exactly why this is easy to miss: nothing anywhere reports failure,
the traces are simply unreadable.

Fixed by adding `metro.config.js` built on `getSentryExpoConfig` from
`@sentry/react-native/metro`. Verified by exporting locally before and after: zero
`sentry-dbid-*` markers before, `sentry-dbid-79f420e9-...` after.

**The helper now accepts an optional Sentry scope.** 2026-09-26 (SIM-220) added the
fourth `scope?: ReportScope` argument so callers can attach tags and fingerprints without
forking the capture policy. `reportSignInFailure` uses it to group handled sign-in failures
by the stage they came from (`link-precondition`, `supabase-link`, or a Firebase
`AccountLinkError` stage) while still keeping the raw provider error off the event.

Still unverified: that a real error symbolicates end-to-end in Sentry. The bundle now
carries the ID and the upload is enabled, but only a triggered error on a shipped build
proves the whole chain.

## Related

- [Project Intent](../intent/project-intent.md)
- [Decision: Optimistic store state and derived reads](004-optimistic-store-state-and-derived-reads.md)
- [Decision: ESLint size limits and extraction](019-eslint-size-limits-and-extraction.md)
- [Decision: Firebase ships, Supabase gated off](007-firebase-ships-supabase-gated-off.md)

## Status
- **Created**: 2026-08-05 (Phase: Build)
- **Status**: Accepted
- **Note**: Written during a pre-submission audit that found crash reporting initialised but
  never fed. The source-map half is explicitly unfinished and blocked on a credential.

## Amendment — 2026-10-08: no account id reaches Sentry (GOO-1016)

Every app on the shared Firebase project shares one sign-in, so a user id on Sentry events would let one
person's reports be joined across apps. Simple Rituals never sets a Sentry user and
`sendDefaultPii` is false; `sentryPrivacyContract.test.ts` scans every non-test `.ts`/`.tsx` under
`src/` and `App.tsx` for `Sentry.setUser`, a scope's `setUser` or `setUser` imported from Sentry.
`beforeSendEvent` and `beforeSendTransactionEvent` drop `user` from every JS event, including the
native installation id the SDK's `DeviceContext` integration copies onto an event that has no user
(`@sentry/react-native` 7.11.0 `devicecontext.js:38-40`, before `beforeSend`). Structured logs keep
only their allowlisted attributes (`beforeSendLog`), so the SDK's `user.*` log attributes never
leave. What still carries an id, the exact list:
- native crash reports carry Sentry's per-install installation id as the user id, since no user is
  ever set;
- release-health sessions carry that installation id as `did`.

That id is random and made by Sentry for this app on this device, never the account id, but every
account on the device shares it; native reports bypass `beforeSend`. Existing Sentry issues are not
re-keyed. Sentry's last 30 days held only installation-id-shaped user ids, no uid.

