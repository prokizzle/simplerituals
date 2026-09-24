# Decision: The Firestore rules and the Apple revoke function live in the monorepo's backend/firebase

## Context
Decision 027 kept `firestore.rules` and its tests in `feeling-mindful-backend`, because "the
test that guards them must live beside them or it will not be run when someone changes them",
and because the rules were changed, reviewed and deployed there. Three things have changed
since:

- This app was folded into the `goodparts` monorepo (#534). Its own deletion code and the
  rules that deletion depends on no longer share a repository.
- On 2026-09-23 every Cloud Function in `goodparts-prod` was deleted, including
  `simpleRitualsAppleRevoke`, the endpoint decision 010 calls. Apple-account deletion has
  failed closed since, with "Deletion incomplete", in build 24 and every later build.
- The rules fix this app's deletion needs, `allow delete` on `users/{uid}/profile/*`, existed
  only on the #534 fold branch. The deployed ruleset (`9170d047`, 2026-06-21) denies it, so
  once the function is back, an Apple-linked account with a profile document would be revoked
  and partly deleted, then stop. Decision 027's pending SIM-209 Task 4 landed only as the
  unpushed `f1fbd26` in `feeling-mindful-backend`.

## Decision
The rules and their emulator suite, and `simpleRitualsAppleRevoke` and its tests, live in the
monorepo at `backend/firebase/` (root decision 018). This supersedes decision 027's custody
choice. 027's reasoning still holds, and it is why the tests moved with the rules.

1. **Custody.** `backend/firebase/firestore.rules` is the source of truth for the whole
   `goodparts-prod` ruleset. It is changed and reviewed there, and deployed only with the
   scoped command in `backend/firebase/README.md`, before the function.
2. **Tests.** The suite keeps the SIM-209 `rituals` and `completions` cases, the profile
   owner-delete case, and an account-deletion sweep over every collection `dataReset.ts`
   deletes: `rituals`, `completions`, `profile` and `installations`. It runs in
   `backend-firebase.yml` under the emulator, and `test:rules` fails rather than skips when
   there is no emulator, which closes 027's CI-skip finding for good.
3. **The endpoint is a contract.** The function's name, region and project are compiled into
   shipped builds (decision 010). A contract test in `backend/firebase/` pins them.
4. **Auditability.** `docs/security/firestore-rules-audit.md` stays the app-side record of
   what is deployed. Its source-of-truth row now names `backend/firebase/firestore.rules`.
5. **Profile owner-delete has a cost, which is recorded.** Deleting and re-creating the
   profile resets the server-managed fields to absent: `trialEntriesUsed` can be cleared and
   `subscriptionStatus` dropped, though never granted. Nothing reads them today, so today
   the delete rule costs nothing. But no billing or quota enforcement may be restored on the premise
   that the rules protect those fields (root decision 018, audit F5).
6. **Cross-app isolation is still recorded, not solved.** Scoping is still by uid only
   (audit F4, FMA-71, FMA-72).

## Rationale
027 put the rules beside their tests, in the repository where a rules change is made and
reviewed. After the fold that repository is this monorepo: a change to how this app deletes an
account and a change to the rules that allow it now land in one reviewed history. It is a move
of the only copy, not the vendored copy 027 feared, so there is nothing to drift from. Keeping
them apart had already cost this app twice: the functions were deleted from production on the
premise that nothing in the monorepo called them, and the profile-delete fix never reached
`feeling-mindful-backend`'s `main`.

## Alternatives Considered
- **Keep decision 027.** Rejected: `feeling-mindful-backend` is to be archived, its `main` has
  neither the profile-delete rule nor the revoke function's check that the Apple code belongs
  to the caller, and a deploy from its full tree would recreate 23 unrelated functions.
- **Vendor a copy here with a drift guard (027's fallback).** Rejected: after a move there is
  one copy, so there is no drift to guard against.
- **Put the function under `apps/simplerituals/functions/`.** Rejected at the root (decision
  018): server code would sit under `apps/`, inside a project whose runtime version is a
  fingerprint, and custody of the rules would still sit elsewhere.

## Outcomes
- 2026-09-23 (SIM-212) — Imported with history and tested. All 16 rules cases pass under the
  emulator. Run against the deployed ruleset `9170d047`, the profile-delete case and the
  deletion sweep fail, as expected. Deploying the rules and then the function is still pending.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Permanent account deletion](../intent/feature-permanent-account-deletion.md)
- [Decision: Firestore rules live with the backend, and the app carries a linked audit rather than a copy](027-firestore-rules-custody-and-testing.md)
  — superseded by this decision
- [Decision: Apple token revocation runs on a server endpoint, never in the client](010-server-side-apple-token-revocation.md)
- [Decision: Account deletion as an ordered state machine with injected side effects](009-provider-aware-deletion-state-machine.md)
- [Decision: backend/firebase Holds Simple Rituals' Function and the goodparts-prod Rules](../../../../context/decisions/018-backend-firebase-custody.md)
  — the monorepo root mesh
- [Audit: Firestore rules UID scoping](../../docs/security/firestore-rules-audit.md)

## Status
- **Created**: 2026-09-23 (Phase: Build)
- **Status**: Accepted
- **Note**: Written with the SIM-212 restore. Supersedes decision 027.
