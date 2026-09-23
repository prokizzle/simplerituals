# Decision: EAS Update, gated by a fingerprint runtime version

## Context

The app had no over-the-air update capability at all. Verified rather than assumed:
`expo-updates` was absent from `package.json`, `app.json` carried no `updates` or
`runtimeVersion` key, no `eas.json` profile declared a `channel`, `eas channel:list`
returned an empty page, and the generated `ios/SimpleRituals/Supporting/Expo.plist` read
`EXUpdatesEnabled: false`. A strict search for `expo-updates` / `EAS Update` / `OTA` across
`context/`, `docs/`, `SPEC.md` and `AGENTS.md` returned nothing — this was never decided
against, just never done.

Without it, every fix ships through App Review. This session alone produced several defects
that were pure JS and would each have cost a full review cycle: a delete control hidden
under the keyboard, icons rendered invisible by compounded opacity, a title that shifted
between modes.

## Decision

Adopt **EAS Update** via `expo-updates`, with `runtimeVersion` set to the **`fingerprint`**
policy and one channel per build profile.

```json
"runtimeVersion": { "policy": "fingerprint" }
```

Channels: `development`, `preview`, `production` — matching the existing `eas.json` profiles.

## Rationale

**`fingerprint` makes the dangerous mistake impossible.** An OTA update ships JavaScript to
an already-installed binary. If that JS expects native code the binary does not contain, the
app crashes on launch — for everyone who received it, with no way to fix it except another
store release. `fingerprint` hashes the native project, so the runtime version changes
automatically whenever a native module or native config changes, and an incompatible update
physically cannot reach that binary.

The alternative policies rely on a human remembering. That is the wrong bet here
specifically: this repo has already been bitten twice in one session by a native/JS
mismatch that every automated gate passed —
[Anti-pattern: Stale native assets survive an incremental prebuild](../knowledge/anti-patterns/stale-native-assets-survive-incremental-prebuild.md)
and the missing Sentry debug ID in
[Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md).
Both were invisible until someone inspected the built artifact. A policy whose safety depends
on noticing that class of change would fail the same way.

**The cost is the correct behaviour, not a limitation.** Under `fingerprint`, adding a native
dependency forces a new store build. That is exactly what should happen.

**OTA is for fixes, not for shipping features around review.** App Review permits
interpreted-code updates that do not change the app's primary purpose. Using EAS Update to
introduce features, alter pricing, or change what the app fundamentally does is a
Guideline 3.3.2 problem and risks the account, not just the release. The rule for this repo:
if a change would need new screenshots or a new "What's New", it goes through review.

**Launch is never blocked on the network.** `EXUpdatesLaunchWaitMs: 0` — the app starts from
the bundle it has and fetches in the background. A person opening the app on a bad connection
must never wait on an update check; this app's whole premise is opening it briefly.

**A downloaded update is offered, never taken.** `expo-updates` does not restart the app on
its own — the bundle stays dormant until a cold start unless `Updates.reloadAsync()` is
called. Nothing here calls it automatically. A thin dismissible banner (`UpdateBanner`) offers
"Reload now"; ignore it and the update applies on the next cold start anyway.

A banner rather than a modal, deliberately. Someone opens this app for fifteen seconds to tick
one thing off — a dialog demanding a decision about app updates is the friction the product
removed streaks to avoid ([ADR 021](021-one-today-hero-no-picker.md)). A strip they can ignore
costs nothing. It also cannot be tapped at the wrong moment: the ritual editor is a `pageSheet`
Modal, so it covers the banner and the reload can never land mid-edit.

Surveyed across the org's Expo apps rather than decided fresh. **No app reloads
automatically**, but they split on whether to offer it:

| app | checks on foreground | applies the update |
|---|---|---|
| `goodparts` | yes, throttled 15min | next cold start only — never reloads |
| `simplerituals` (this) | yes, throttled 15min | next cold start only — never reloads |
| `wafflecamp-mobile` | yes, idle-scheduled | **user-initiated** — dialog with Update / Dismiss |
| `cutengine` | on mount | banner via `isUpdatePending`; no reload |
| `music-rotation`, `becomingone` | no custom handling | native default |

`goodparts` states the reason in a comment — *"We never call reloadAsync mid-session — this is
a journaling app, and an unexpected reload could interrupt an active recording or lose an
in-progress entry."* This app follows it, and the character of the product is why: a person
opens SimpleRituals for fifteen seconds to tick one thing off. Interrupting that with a modal
about app updates is precisely the sort of friction the product exists to avoid — the same
reasoning that removed streaks and completion scoring
([ADR 021](021-one-today-hero-no-picker.md)). `wafflecamp-mobile` is a different kind of app,
where a session is long enough that an update prompt is reasonable.

**Reloading is not a one-liner, and `wafflecamp-mobile` paid for that lesson.** It had to
cancel in-flight React Query fetches, flush the microtask queue, and tear down Supabase
channels before calling `reloadAsync`, because destroying the JS runtime while JSI-backed
promises were live crashed with `EXC_BAD_ACCESS`.

This app's exposure is smaller than it first looked: reads are one-shot `getDocs`, with no
`onSnapshot` listeners and no React Query. The whole surface is the keyed completion write
queue. So `reloadForUpdate` drains it via `drainCompletionWrites()` — settled, not resolved,
since a failed write must not block the reload and has already been rolled back at its call
site — then flushes the microtask queue before reloading. Without the drain, a ritual someone
had just ticked off would vanish on relaunch with no trace. A test asserts the write completes
before `reloadAsync` fires.

`src/updates/otaUpdates.ts` mirrors goodparts' service directly, and a test asserts
`reloadAsync` is never called so the policy cannot be quietly reversed.

**Checking on foreground, not only on launch, is the part that matters.**
`EXUpdatesCheckOnLaunch: ALWAYS` fires on a cold start only. This app is opened for seconds
and backgrounded, and iOS can keep it resident for days — so a launch-only check would leave a
resident app never seeing an update at all. `useOTAUpdates` re-checks on every foreground,
throttled to 15 minutes so a burst of app switches does not hammer the server.

## Alternatives Considered

- **`appVersion` policy** — rejected. Ties the runtime version to `app.json` `version`, which
  means every native change must be paired with a version bump, by hand, every time. One
  forgotten bump ships a crash-on-launch to everyone on the previous binary. The failure is
  silent until it is catastrophic.
- **`sdkVersion` policy** — rejected outright. Every SDK 57 build shares a runtime version
  regardless of which native modules it contains, so it offers almost no protection.
- **No OTA at all** — rejected, but it was a real option. It is the simplest thing that can
  possibly work and removes an entire class of risk. Rejected because the cost is measured in
  review cycles per JS typo, and `fingerprint` removes the risk that made "no OTA" attractive.
- **Enable it later, after v1 ships** — considered seriously. `expo-updates` is a *native*
  dependency: a binary without it can never receive an update, so deferring means v1 users are
  permanently uncoverable and the capability only begins with v1.0.1. Installing now costs a
  rebuild that was needed anyway.

## Outcomes

`expo-updates@~57.0.12` installed. `app.json` carries the update URL and
`runtimeVersion: { policy: "fingerprint" }`; `eas.json` maps one channel per profile
(`development` / `preview` / `production`).

**`eas update:configure` wrote `appVersion`, not `fingerprint`** — that is its default, and it
silently overwrites whatever policy you intended. It was corrected by hand. Anyone re-running
that command must re-check the policy afterwards.

Verified against the generated native project rather than the config that requests it —
`ios/SimpleRituals/Supporting/Expo.plist` went from `EXUpdatesEnabled: false` to:

```json
{ "EXUpdatesEnabled": true,
  "EXUpdatesRuntimeVersion": "file:fingerprint",
  "EXUpdatesURL": "https://u.expo.dev/b19d1ada-c689-44aa-a706-d1c379813802",
  "EXUpdatesLaunchWaitMs": 0 }
```

The fingerprint resolves to a real, **deterministic** value — `99f24e45…` from 97 sources,
identical across repeated runs. An unstable fingerprint would silently break update delivery,
so this is worth re-checking if the policy is ever changed.

The safety property was tested rather than assumed:

| change | fingerprint | meaning |
|---|---|---|
| baseline | `99f24e45…` | — |
| JS-only edit | `99f24e45…` unchanged | OTA reaches users ✓ |
| native config edit (`supportsTablet`) | `46f75fba…` changed | OTA correctly blocked ✓ |
| `expo` + `expo-notifications` patch bump | `69c32024…` changed | OTA correctly blocked ✓ |

That last row happened for real in the same change: `expo` 57.0.10 → 57.0.11 and
`expo-notifications` 57.0.8 → 57.0.9 were folded in to restore `expo-doctor` to 20/20, and the
fingerprint moved on its own — exactly the behaviour that makes this policy safe.

**Still unproven: that an update actually reaches an installed binary.** Publishing an update
demonstrates nothing about delivery. This needs a build carrying `expo-updates` installed on a
device, then an `eas update` published to its channel and observed to arrive. Note that
**build 22 and everything before it can never receive an update** — `expo-updates` is native,
so coverage begins with the next build.

## Related

- [Project Intent](../intent/project-intent.md)
- [Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md)
- [Decision: Env and build config self-disable](014-env-and-build-config-self-disable.md)
- [Anti-pattern: Stale native assets survive an incremental prebuild](../knowledge/anti-patterns/stale-native-assets-survive-incremental-prebuild.md)

## Status
- **Created**: 2026-08-07 (Phase: Build)
- **Status**: Accepted
- **Note**: `fingerprint` chosen explicitly by the product owner over `appVersion` after the
  crash-on-launch failure mode was laid out.
