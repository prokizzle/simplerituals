# Decision: Firestore rules live with the backend, and the app carries a linked audit rather than a copy

> **Superseded by** [Decision 028: The Firestore rules and the Apple revoke function live in the monorepo's backend/firebase](028-rules-and-revoke-function-in-backend-firebase.md).
> After the fold into the monorepo, the rules and their tests moved together, for the reason
> this decision gives, and `feeling-mindful-backend` is no longer their source of truth.

## Context
`firestore.rules` does not exist in this repo. The rules that protect SimpleRituals'
data live in `feeling-mindful-backend`, are deployed to the shared `goodparts-prod`
project, and govern a `users/{uid}` tree that the sibling IFS app also writes. SIM-209
required verifying that every document this app writes is scoped to its owning uid, and
deciding where the rules live and how they are tested — because the rules are the only
thing keeping one app's data out of the other's reach.

The verification (see `docs/security/firestore-rules-audit.md`) found the deployed rules
byte-identical to the backend repo's `firestore.rules`, and confirmed owner-only scoping
for `users/{uid}/rituals`, `users/{uid}/completions` and `users/{uid}/profile/data`. It
also found that the backend's existing rules suite never exercises `rituals` or
`completions`, and that the suite may be silently skipped in CI because it is
`describe.skip` unless `FIRESTORE_EMULATOR_HOST` is set.

## Decision
`feeling-mindful-backend` remains the single source of truth for both `firestore.rules`
and its rules tests. This repo does **not** vendor a copy of the rules.

1. **Custody.** The rules are changed, reviewed and deployed where they are owned. The
   backend repo already has `@firebase/rules-unit-testing`, a `test:rules` script, and a
   CI step for it; a second copy in this repo would be a security artifact that drifts.
2. **Tests.** The backend suite gains explicit `rituals`/`completions` block-1 cases so
   this app's guarantee is enforced where the rules are edited. The CI-skip condition is
   resolved in the same change so a green rules step means the tests actually ran.
3. **Auditability from the app side.** This repo keeps
   `docs/security/firestore-rules-audit.md` — the deployed ruleset id, timestamps,
   sha256, the deployed text, and the per-collection scoping matrix — plus this ADR.
   That is the app-side record; it links to the backend source rather than duplicating it.
4. **Cross-app isolation is recorded, not re-solved.** The uid-only scoping and the
   provider-identity collision risk are documented and linked to FMA-71 (multi-app
   scoping) and FMA-72 (named databases). Moving SimpleRituals to a distinct namespace or
   database is an architectural change to the shared project and belongs to those efforts.

**Fallback trigger:** if Task 4 proves the backend rules suite skips in CI and the skip
cannot be fixed, adopt the vendored alternative below — copy `firestore.rules` into this
repo, run emulator tests here, and add a checksum test that fails when the copy drifts
from a pinned hash.

## Rationale
The rules deploy from the backend repo and are edited there; the test that guards them
must live beside them or it will not be run when someone changes them. A copy in the app
repo creates two versions of a security artifact with no owner for reconciliation, and the
first rules change after vendoring would make the app-side copy a lie.

Recording the *deployed* ruleset id, timestamp and hash in this repo gives the app-side
audit its evidence anchor: a future reader can see not just what the rules say but exactly
which revision was verified, without trusting a copy.

## Alternatives Considered
- **Vendor `firestore.rules` into this repo + emulator tests + drift guard** — rejected as
  the default because two copies of a security artifact drift and the backend repo is where
  a rules change is made and reviewed. Retained as the fallback if backend CI cannot be
  trusted to run the suite.
- **Add rules tests only in this repo, pointing at the backend file by path** — rejected:
  the path is outside this repo and CI, so the test cannot run here without a checkout of
  the other repo.
- **Do nothing beyond reading the rules** — rejected: SIM-209's whole point is that the
  claim was unverified; a one-off manual read leaves no regression protection.
- **Move SimpleRituals to its own named database now** — rejected here as out of scope: it
  is FMA-72's architectural decision and would change the app's backend config, not just
  its verification.

## Outcomes
- 2026-09-21 — Deployed rules verified byte-identical to the backend source (ruleset
  `9170d047-12da-4d4d-933b-890dd1560e3d`, updated 2026-06-21). `rituals`, `completions`
  and `profile/data` confirmed owner-only. See `docs/security/firestore-rules-audit.md`.
- Pending: backend rules-suite coverage for `rituals`/`completions` and the CI-skip fix
  (SIM-209 Task 4).
- 2026-09-23 — Task 4 landed only as `f1fbd26` in `feeling-mindful-backend`, never pushed. It
  came into the monorepo's `backend/firebase/` with the rules (SIM-212); see decision 028.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Audit: Firestore rules UID scoping](../../docs/security/firestore-rules-audit.md)
- [Decision: The Firestore rules and the Apple revoke function live in the monorepo's backend/firebase](028-rules-and-revoke-function-in-backend-firebase.md)
  — supersedes this decision

## Status
- **Created**: 2026-09-21 (Phase: Verification)
- **Status**: Superseded
- **Note**: Written during SIM-209 from the deployed-rules verification. Superseded on
  2026-09-23 by decision 028 (SIM-212).
