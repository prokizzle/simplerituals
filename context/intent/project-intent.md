# Project Intent: SimpleRituals

## What

SimpleRituals is a calm iPhone habit app built around one screen a person opens
each morning. The day is split into three parts — morning, afternoon and
evening — each holding a short list of rituals grouped by how binding they are
(Must, Should, Could, and an explicit Won't for things deliberately parked).
Tapping a circle marks a ritual done for today; the day view surfaces one next
ritual at a time above the rest of the day's list, and lets a ritual be postponed rather
than failed. Rituals can be written by the person or adopted from curated,
human-authored sets. A month calendar and a five-week consistency view show
which days were kept and which were gaps, without ever fabricating detail. One
quiet reminder can arrive as each chosen part of the day opens. The morning is
free forever; unlocking the afternoon and evening is a single lifetime purchase
that follows the person's account, never the phone.

## Why

Habit apps fail people in two ways: they demand a signup before proving
anything, and they turn a missed day into an accusation. SimpleRituals removes
both. Someone can start in one tap with no account and only later attach a
sign-in to make their library recoverable. The tiering, the postpone action and
the generous "any completion counts" history rule are all there to let a person
keep an honest list without failing at it. Underneath the calm surface the
product is built on one uncompromising promise: it never lies about the
person's data. A change that could not be saved is undone and said out loud, an
interrupted account restore resolves into either the fully merged library or
the original one, a deletion that did not fully complete never reports success,
and yesterday's check-marks never quietly inflate today.

## Current State

Production-candidate for a first iPhone release. Running Expo SDK 57 / React
Native 0.86 / React 19.2.3 on Firebase Firestore with anonymous-first auth,
RevenueCat for the lifetime unlock, and fully on-device reminders. The release
spec's blocking work is complete — SDK 57 upgrade, account snapshot/merge with
a durable migration journal, provider-aware deletion with server-side Apple
token revocation, a lifetime-only product allowlist at both purchase
boundaries, serialized and deadlined writes with rollback, a recoverable
startup path, real tests on every enabled path, one device smoke flow, and a
build-time preflight that fails a misconfigured release. What remains is
physical-iPhone QA of auth linking, deletion and purchases on a dev build. The
Library (curated sets) and the stats screen are complete but ship behind
default-off build flags, along with the tab bar — so the released app runs in
single-page mode: setup, the day screen, and a settings screen that also hosts
the calendar. A full alternate Supabase backend exists in-tree behind a
triple-gated flag that cannot be enabled in a release bundle; Firestore remains
the production backend until that path reaches parity on account migration and
deletion.

## Current Features

- Instant start without signup
- Optional account linking
- Returning-account restore and merge
- Permanent account deletion
- The day's ritual feed
- Morning, afternoon and evening windows
- Create, edit, move and delete rituals
- Curated ritual sets (built, flag-off)
- Kept days, gaps, and consistency over time (calendar shipped; stats flag-off)
- One-time full-day unlock
- Gentle nudges
- Guided first-run setup
- Recoverable startup and honest save failures
- Quiet settings, legal and support
- Assistive-technology-navigable interface

## Related

Features:

- [Instant start without signup](feature-instant-start-without-signup.md)
- [Optional account linking](feature-optional-account-linking.md)
- [Returning-account restore and merge](feature-returning-account-restore.md)
- [Permanent account deletion](feature-permanent-account-deletion.md)
- [The day's ritual feed](feature-daily-ritual-feed.md)
- [Morning, afternoon and evening windows](feature-time-of-day-windows.md)
- [Create, edit, move and delete rituals](feature-personal-ritual-editor.md)
- [Curated ritual sets](feature-ritual-packs.md)
- [Kept days, gaps, and consistency over time](feature-day-history-and-consistency.md)
- [One-time full-day unlock](feature-full-day-unlock.md)
- [Gentle nudges](feature-gentle-reminders.md)
- [Guided first-run setup](feature-guided-first-run-setup.md)
- [Recoverable startup and honest save failures](feature-trustworthy-sync-and-startup.md)
- [Quiet settings, legal and support](feature-quiet-settings-and-support.md)
- [Assistive-technology-navigable interface](feature-accessible-interface.md)

Decisions:

- [The application stack](../decisions/001-expo-react-native-typescript-stack.md)
- [Anonymous-first auth, persisted on device, with optional provider linking](../decisions/002-anonymous-first-auth-with-optional-linking.md)
- [Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](../decisions/003-derived-day-completion-model.md)
- [Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](../decisions/005-serialized-writes-and-deadlines.md)
- [Everything reaches persistence through a thin flag-dispatching facade](../decisions/006-backend-facade-behind-flag.md)
- [Firestore remains the production backend; the alternate backend ships hard-disabled](../decisions/007-firebase-ships-supabase-gated-off.md)
- [A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](../decisions/008-durable-migration-journal-and-merge.md)
- [Account deletion as an ordered state machine with injected side effects](../decisions/009-provider-aware-deletion-state-machine.md)
- [Apple token revocation runs on a server endpoint, never in the client](../decisions/010-server-side-apple-token-revocation.md)
- [RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](../decisions/011-revenuecat-lifetime-only-and-uid-bound.md)
- [Track the purchase funnel with RevenueCat impressions and scrubbed Sentry logs](../decisions/032-purchase-funnel-telemetry.md)
- [An anonymous PostHog usage funnel, with a fixed event and property allowlist](../decisions/035-anonymous-posthog-usage-funnel.md)
- [The facades reach the Supabase backend through one guarded dynamic import](../decisions/033-supabase-backend-out-of-the-release-bundle.md)
- [One pure function decides which parts of the day are unlocked](../decisions/012-window-gate-single-source-of-truth.md)
- [Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](../decisions/013-on-device-reminders.md)
- [Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](../decisions/014-env-and-build-config-self-disable.md)
- [Setup leads with the person's own ritual, and guards the destructive starter-list write twice](../decisions/015-onboarding-custom-first-with-destructive-guard.md)
- [A one-useState navigation shell over five explicit startup states](../decisions/016-local-state-shell-and-startup-states.md)
- [Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](../decisions/017-design-tokens-and-single-light-theme.md)
- [Every touchable declares its role, label and state inline](../decisions/018-explicit-accessibility-on-every-touchable.md)
- [A hard 200-line file cap, one component per file, and growth behind hooks](../decisions/019-eslint-size-limits-and-extraction.md)
- [One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](../decisions/020-vitest-jsdom-testing-strategy.md)
- [One Pressable-based touchable primitive with shared pressed, disabled and focus feedback](../decisions/030-one-pressable-touchable-primitive.md)

Elsewhere in the mesh:

- [Anti-patterns index](../knowledge/anti-patterns/README.md)
- [Agents](../agents/README.md)
- [Changelog](../evolution/changelog.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Written from the supplied project intent and cross-checked against
  `SPEC.md`, `AGENTS.md`, `app.json`, `package.json` and the source tree. The
  Current State section describes the repository as of this date: three
  surfaces (curated sets, stats, tab bar) are complete in-tree but ship behind
  build flags that default to off, and the alternate backend cannot be enabled
  in a release bundle.
