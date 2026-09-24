# Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification

> **Superseded in part by** [Decision 029: A known credential switches with the conflict's pendingToken, and the destination is proven before the source is deleted](029-pending-token-switch-and-proven-destination.md).
> Two parts of this decision are replaced: the switch credential
> (`credentialFromError(e) ?? … ?? credential`) and the order that deleted the source before
> signing in. The original credential was spent by the link, so re-sending it failed for every
> returning Apple user (SIM-218). The collision scope, the journal, the merge and the read-back
> verification below still stand.

## Context
Linking fails when the Apple or Google credential already belongs to another account —
the exact situation of a returning person reinstalling the app — and surfacing that as
an error would strand them permanently.

Recovering means reading the anonymous data, deleting it, rotating the session and
writing a merge across a network, on a phone that can be killed at any moment, while
per-user security rules only let a session touch its own data. `SPEC.md` sets the
invariants: V5 (snapshot before switch), V6 (merge shape), V7 (journal before source
delete, restore or retain on failure, "⊥ success copy"), V8 (the exact order).

## Decision
**Only the same-credential collision is auto-resolved.**
`src/firebase/accountLinking.ts` narrows to one error code:

```ts
// Only retry sign-in for the SAME credential. 'email-already-in-use' can mean a
// different provider owns that email, where signInWithCredential would throw
// account-exists-with-different-credential — let it propagate to the caller.
const ALREADY_IN_USE = new Set(['auth/credential-already-in-use']);
```

It prefers the fresher credential carried on the error
(`OAuthProvider.credentialFromError(e) ?? GoogleAuthProvider.credentialFromError(e) ??
credential`, "the original token may have been consumed by the failed link attempt"),
signs into the pre-existing account and returns `{ status: 'switched', uid }`. Call
sites branch on the two-case `LinkOutcome` union (`'linked' | 'switched'`), which
`SPEC.md` I.auth names as the contract.

**The switch follows a fixed, journalled order.** `switchToExistingAccount` snapshots
the source, journals `stage: 'snapshotted'`, deletes the source data *while still
signed in as it*, journals `'source-deleted'`, calls `signInWithCredential`, journals
`'switched'` with `destinationUid`, then calls `finishAccountMigration`. The journal
lives in device storage under `simplerituals.pendingAccountMigration`
(`src/firebase/accountMigration.ts`). `finishAccountMigration` reads the destination,
merges, writes, verifies, rebinds RevenueCat, and only then clears the journal:

```ts
const merged = mergeAccountSnapshots(journal.snapshot, existing);
await writeAccountSnapshot(destinationUid, merged);
if (!await verifyAccountSnapshot(destinationUid, merged)) {
  throw new Error('Could not verify migrated account data');
}
const { isRevenueCatConfigured } = await import('../revenuecat/config');
if (isRevenueCatConfigured) {
  const { default: Purchases } = await import('react-native-purchases');
  await Purchases.logIn(destinationUid);
}
await clearMigrationJournal();
```

**Failure before rotation restores; failure after retains.**
`catch { if (!switched) await restoreMigrationSource(journal); throw error; }`.
`restoreMigrationSource` re-writes the snapshot and verifies it, throwing "Could not
restore rituals after account switch failed" if verification fails.
`resumePendingAccountMigration(uid)` runs on every startup from
`src/backend/auth.ts`'s `ensureAuth()`: it restores when `uid === journal.sourceUid`,
returns untouched when a different destination is recorded, and otherwise stamps the
journal `'switched'` and finishes forward.

**The merge is existing-first and additive.** `mergeAccountSnapshots` keeps the
existing account's rituals in their given order, appends only ids unique to the
anonymous side, re-derives contiguous `position` values per window
(`WINDOWS.flatMap(... .map((document, position) => ...))`), unions completion ids per
`{dateId}_{timeOfDay}` key (`[...new Set([...completedIds(current),
...completedIds(document)])]`), keeps the existing profile when present, and forces
`activePackId: null` only when anonymous-only rituals were actually appended
(`rituals.appended`).

**Verification is containment, not equality.** `containsDocuments` builds a map of the
actual documents and checks that every *expected* document matches, comparing
key-sorted `normalized()` JSON. `accountMigration.test.ts` has the regression case:
"verifies migrated documents when another device adds data concurrently."

## Rationale
Only the same-credential collision is safe to auto-resolve; an email collision can
mean a different provider owns that address, which is why the code comments call out
`account-exists-with-different-credential` explicitly.

The journal is the only thing that survives a process kill, so it must be written
before the first destructive step and cleared only after the last verifying step —
V7's "migration journal persisted before source delete". Deleting the source *before*
rotating the session is forced by per-user rules: once signed in as the destination,
the app can no longer touch the source uid's documents. V8 fixes the whole sequence:
"snapshot+journal, delete source Firestore while old session active, switch, merge,
verify destination, rebind RevenueCat, clear journal."

The pre-existing account represents long-lived history so it wins conflicts, while the
anonymous side is at most a few days of new work and is purely additive. Unioning
completions means neither side's record of a day is erased — V6: "ritual-id collision
existing wins; completion ids union by date/window; custom merge → `activePackId=null`."

Write acknowledgements are not proof the merged shape landed, hence the read-back.
Containment rather than equality is required because a second device can legitimately
add documents mid-migration, and the test named above guards exactly that.

## Alternatives Considered
- **Surface the collision as a generic sign-in failure** — rejected: the returning person
  can never get back in.
- **Retry sign-in for any "already in use" code** — rejected: silently wrong for
  cross-provider email collisions, as the `ALREADY_IN_USE` comment records.
- **Server-side migration** — rejected: `docs/supabase-backend-spec.md` §2 records "No
  backend. No Cloud Functions, no LLM, no scheduled jobs"; the only server dependency
  in the whole app is the Apple revoke endpoint (Decision 010).
- **Keep migration state in memory** — rejected: a crash mid-switch would lose the
  library permanently, since the source data is already deleted by then.
- **Newest-timestamp-wins merge** — rejected: the anonymous side is almost always newer
  and would overwrite real history. (That is precisely the divergence documented for the
  alternate backend in Decision 007.)
- **Full equality verification** — rejected: false failures on concurrent writes, with an
  explicit regression test asserting the containment behaviour instead.

## Outcomes
- 2026-09-24 (SIM-218) — The switch failed in production for a returning Apple user on build 24.
  - `credentialFromError` returned `null`, because the link request never asked for the IdP
    credential.
  - `?? credential` therefore re-sent the Apple token that the link had just spent.
  - The sign-in was refused after the library had been deleted, and the restore wrote all 28
    documents back.
  - The failure was never reported.

  Decision 029 replaces the credential choice and the order.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Feature: Optional account linking](../intent/feature-optional-account-linking.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Setup leads with the person's own ritual, and guards the destructive starter-list write twice](015-onboarding-custom-first-with-destructive-guard.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Pattern: Staged durable journal with restore, existing-first merge and read-back verification](../knowledge/patterns/staged-migration-journal.md)
- [Decision: A known credential switches with the conflict's pendingToken, and the destination is proven before the source is deleted](029-pending-token-switch-and-proven-destination.md)
  — supersedes this decision's credential choice and order

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted, superseded in part by decision 029
- **Note**: Documented from existing implementation. On 2026-09-24 decision 029 (SIM-218)
  replaced its credential choice and its delete-before-sign-in order.
