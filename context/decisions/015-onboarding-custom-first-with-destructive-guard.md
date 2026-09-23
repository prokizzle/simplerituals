# Decision: Setup leads with the person's own ritual, and guards the destructive starter-list write twice

## Context
Adopting a starter list replaces the ritual set: `executeSwitchToPack` writes the new
rituals and then `deleteDoc`s every current ritual whose id is not in the new set.

During setup a returning person can sign in on the first screen, which — via the
`switched` outcome and the migration flow (Decision 008) — merges their existing
library into the store. Walking on to the starter step after that would destroy exactly
what was just restored. `SPEC.md` §G names "⊥ user-data loss" as a goal.

## Decision
**The choice step leads with the person's own ritual.** `PackScreen` renders "Create
one ritual" as a large, visually dominant `customChoice` card (`minHeight: 132`,
accent-soft background, eyebrow "MAKE IT PERSONAL") above an `orLabel` reading "OR
START WITH A READY-MADE LIST" and a secondary list of packs. Choosing one clears the
other — `OnboardingView` passes `onSelect={(id) => { setSelectedPackId(id);
setCustomRitual(null); }}`, and `PackScreen` computes pack selection as `!hasCustomRitual
&& p.id === selectedId`. `buildOnboardingPreview` makes the custom ritual always win:
"A custom ritual always wins over the selected pack — the two paths are mutually
exclusive, and PackScreen clears one when the other is chosen."

**Three independent guards protect the destructive write.**

1. *Sign-in bail-out.* `useAccountSignIn` fires `onAccountRestored` only for a
   `'switched'` outcome; `OnboardingView.handleAccountRestored` closes the sheet,
   marks setup complete and exits:
   ```ts
   // Signing in with a credential that already had an account makes this a
   // returning user, not a first-run one — their library has just been merged
   // back in. Leave onboarding immediately: walking on to the pack step would
   // run switchToPack, which deletes every ritual outside the chosen pack.
   ```
2. *Call-site re-check.* `handleComplete` re-evaluates `hasRestoredLibrary()` — a
   helper that reads `useRitualStore.getState().rituals` and returns true if any window
   is non-empty — immediately before switching:
   ```ts
   } else if (isPacksEnabled && selectedPackId && !hasRestoredLibrary()) {
   ```
   with a comment naming the bypass it defends against: "paths that bypass it (a merge
   that throws after the session already switched, then a relaunch) cannot destroy the
   library either."
3. *Feature flag.* The same branch is gated on `isPacksEnabled`, which is `false` in
   `app.json` today.

**The restore callback is routed through a promise.**

```ts
if (onAccountRestored) {
  void Promise.resolve()
    .then(onAccountRestored)
    .catch((e) => console.error('Account restore handler failed:', e));
}
```

commented "Callers pass async handlers (onboarding awaits an AsyncStorage write), so
route the call through a promise: this contains a synchronous throw and an async
rejection alike, keeping a failed handler from escaping as an unhandled rejection or
from skipping the onDone() below that dismisses the sheet."

**Completion ensures a session and verifies the write.** `handleComplete` calls
`initialize()` first if there is no uid ("switchToPack silently no-ops if auth isn't
ready yet; ensure a uid first and verify the write happened before marking onboarding
complete"), throws `'Custom ritual not saved'` when `addRitual` returns false, throws
`'Not authenticated. Pack not saved'` if there is still no uid, and otherwise alerts
"Could not finish setup — Your rituals were not saved. Check your connection and try
again."

## Rationale
The sign-in bail-out covers the common path, but a path that bypasses it — a merge that
throws after the session already switched, then a relaunch — must not be able to destroy
the library either. That is defence in depth against irreversible data loss, which the
release spec treats as a hard constraint.

Routing the consumer callback through a promise contains both a synchronous throw and a
rejection, so a failing handler can neither escape unhandled nor skip the sheet
dismissal that follows it.

Leading with the person's own ritual matches the product promise rather than handing
them someone else's list — the screen's own copy is "Begin with one act you can return
to", and the footer's primary label becomes "Continue with my ritual" once one exists.

## Alternatives Considered
- **Rely on the sign-in bail-out alone** — rejected: one bypassed path destroys the
  library, and the bypass is concrete (a throw after session rotation, then relaunch).
- **Make list adoption non-destructive** — rejected: replacement is its defined semantics
  everywhere else in the product; `PackPreviewSheet` tells the user "Replaces your
  current set."
- **Lead with starter lists** — rejected: it makes first run about someone else's rituals.
- **Call the restore handler directly** — rejected: an async caller's rejection would
  escape unhandled and could skip the dismissal.

## Outcomes
The setup-wide submit guard also serializes the top-level Skip action with the
terminal ritual/pack write. The control disables and announces busy while that
write is pending, and `begin()` prevents a same-frame tap from bypassing the
rendered disabled state.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Guided first-run setup](../intent/feature-guided-first-run-setup.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Feature: Curated ritual sets](../intent/feature-ritual-packs.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](008-durable-migration-journal-and-merge.md)
- [Decision: Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](005-serialized-writes-and-deadlines.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](013-on-device-reminders.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
