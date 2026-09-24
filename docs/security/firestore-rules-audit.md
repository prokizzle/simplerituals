# Firestore Rules Audit — UID Scoping (SIM-209)

**Date:** 2026-09-21
**Scope:** Confirm that every Firestore document SimpleRituals writes is readable and
writable only by its owning uid, in the shared `goodparts-prod` project.

## Deployed artifact

| Field | Value |
|---|---|
| Project | `goodparts-prod` |
| Database | `(default)` |
| Release | `projects/goodparts-prod/releases/cloud.firestore` |
| Ruleset | `projects/goodparts-prod/rulesets/341334ff-ca2e-4c26-bd54-e252e22d50ed` (deployed 2026-09-24, SIM-212). At this audit: `9170d047-12da-4d4d-933b-890dd1560e3d` |
| Ruleset createTime | `2026-09-24T04:28:53.999999Z`. At this audit: `2026-06-21T08:03:30.293887Z` |
| Release updateTime | `2026-09-24T04:28:54.252846Z`. At this audit: `2026-06-21T08:03:32.985277Z` |
| Source of truth | `backend/firebase/firestore.rules` in the monorepo (decision 028), deployed from `1311451e`. At this audit: `feeling-mindful-backend/firestore.rules` |
| Deployed sha256 | `2bb439801f7d0a918dc86fe7bf8e42209fe011e34d638925d0af286d03d4726c`. At this audit: `3602c673c242a61729a619d00b918bd189dd4c7b0a8f9efd9e8e44cf1dc80456` |
| Repo sha256 | At this audit, `3602c673c242a61729a619d00b918bd189dd4c7b0a8f9efd9e8e44cf1dc80456` (`feeling-mindful-backend`). `backend/firebase/firestore.rules`: `2bb439801f7d0a918dc86fe7bf8e42209fe011e34d638925d0af286d03d4726c` |
| Diff verdict | **IN SYNC**. The ruleset source fetched after the 2026-09-24 deploy is identical to `backend/firebase/firestore.rules`, which adds profile owner-delete and closes the nested server-only paths. Rollback: re-release `9170d047…` (`backend/firebase/README.md`) |

Fetched via the Firebase Rules REST API (`firebaserules.googleapis.com`) using
`gcloud auth print-access-token` with `x-goog-user-project: goodparts-prod`. Re-read the same
way on 2026-09-23 (SIM-212): the release still pointed at ruleset `9170d047…`, and the source's
sha256 was unchanged. On 2026-09-24 `firebase deploy --only firestore:rules --project goodparts-prod`
released ruleset `341334ff…`, and a re-read confirmed its source matches the repo file.

<details>
<summary>Rules deployed at this audit, ruleset 9170d047 (86 lines, verbatim)</summary>

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isOwner(userId) {
      return request.auth != null && request.auth.uid == userId;
    }

    // Profile fields that are server-managed (Admin SDK only). Clients must never
    // set or change these — they gate billing (subscriptionStatus / trialEntriesUsed)
    // and notification scheduling.
    function serverOnlyProfileFields() {
      return ['subscriptionStatus', 'trialEntriesUsed', 'subscriptionUpdatedAt',
              'subscriptionExpiresAt', 'lastForecastNotified'];
    }

    // User-scoped data: only the authenticated user can read/write their own data.
    // insights, profile, rateLimits, rcWebhookEvents have restricted rules below.
    match /users/{userId}/{subcollection}/{docId} {
      allow read, write: if isOwner(userId)
                         && !(subcollection in ['insights', 'profile', 'rateLimits', 'rcWebhookEvents']);
    }

    // Also allow reads/writes on deeper nested paths (e.g., entries/{id}/parts/{id})
    match /users/{userId}/{sub1}/{doc1}/{sub2}/{doc2} {
      allow read, write: if isOwner(userId);
    }

    // Profile: the client may read and edit its own profile, but cannot touch the
    // server-managed billing/scheduling fields (those are written only via Admin SDK,
    // e.g. the RevenueCat webhook). This is the paywall + cost-cap integrity gate.
    match /users/{userId}/profile/{profileDoc} {
      allow read: if isOwner(userId);
      allow create: if isOwner(userId)
                    && !request.resource.data.keys().hasAny(serverOnlyProfileFields());
      allow update: if isOwner(userId)
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(serverOnlyProfileFields());
    }

    // Rate limits + webhook dedupe: server-managed only (Admin SDK bypasses rules).
    // Client-writable rate limits would let a user reset their own quota.
    match /users/{userId}/rateLimits/{docId} {
      allow read, write: if false;
    }
    match /users/{userId}/rcWebhookEvents/{docId} {
      allow read, write: if false;
    }

    match /users/{userId} {
      // User root document
      allow read, write: if isOwner(userId);

      // Server-generated insights — users can read and only mark as read
      match /insights/{insightId} {
        allow read: if isOwner(userId);
        allow update: if isOwner(userId)
                      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['isRead'])
                      && request.resource.data.isRead is bool;
      }
    }

    // Content collections: any authenticated user can read (shared app content)
    match /meditations/{document=**} {
      allow read: if request.auth != null;
    }
    match /courses/{document=**} {
      allow read: if request.auth != null;
    }
    match /chunks/{document=**} {
      allow read: if request.auth != null;
    }
    match /chunkSubtypes/{document=**} {
      allow read: if request.auth != null;
    }
    match /systemPrompts/{document=**} {
      allow read: if request.auth != null;
    }

    // partsKnowledgeBase: server-only (Cloud Functions) — no client read/write.
    // Contains corpus entries and user-learned entries with embeddings.
    // Queried by Cloud Functions via Admin SDK (bypasses rules).
    match /partsKnowledgeBase/{document=**} {
      allow read, write: if false;
    }
  }
}
```

</details>

## Collection inventory & scoping matrix

Every path the app touches was enumerated from source. There is no `collectionGroup`
query anywhere in `src/` (verified by grep).

| Collection | Written by (file:line) | Read by (file:line) | Governing rule | Verdict |
|---|---|---|---|---|
| `users/{uid}/rituals/{ritualId}` | `src/firebase/writes.ts:34`, `writes.ts:39` (delete), `writes.ts:51` (batch order), `src/store/packOperations.ts:31`, `packOperations.ts:43` (delete) | `src/store/ritualLoadOperations.ts:14` | block 1, lines 19–22 (`rituals` not in exclusion list) | **owner-only** ✅ |
| `users/{uid}/completions/{dateId}_{timeOfDay}` | `src/firebase/writes.ts:21` (set-or-delete), `src/firebase/accountMigration.ts:164` | `src/store/completionOperations.ts:20` | block 1, lines 19–22 (`completions` not in exclusion list) | **owner-only** ✅ |
| `users/{uid}/profile/data` | `src/store/packOperations.ts:37` (`setDoc(..., {merge:true})`), `src/firebase/accountMigration.ts:171` | `src/store/ritualLoadOperations.ts:33` | block 3, lines 32–38 (profile carve-out) | **owner-only** ✅ |

Account deletion (`src/firebase/dataReset.ts:5,10-11`) deletes the three subcollections
above; it introduces no fourth path. The migration journal is device-local
(`AsyncStorage`, `src/firebase/accountMigration.ts:25,98-100`), never Firestore.

The only permissive rules are authenticated **reads** on `meditations`, `courses`,
`chunks`, `chunkSubtypes`, `systemPrompts` (shared content). SimpleRituals writes none
of these. **No rule contains `allow read, write: if true` on any `users/*` path.**

## Findings

### F1 — UID scoping holds (core claim verified)
`rituals` and `completions` are not in the block-1 exclusion list, so they fall through
to `isOwner(userId)`; `profile` is owner-scoped by its own block with the server-managed
fields protected. No collection this app writes is reachable by another uid or by an
unauthenticated client.

### F2 — The guarantee is not enforced by a test (coverage gap)
`feeling-mindful-backend/functions/src/__tests__/firestore-rules.test.ts` (run by
`npm run test:rules` in that repo's CI) covers `profile`, `rateLimits`, `insights`,
`entries/{id}/parts|persons`, shared content, `partsKnowledgeBase` and `collectionGroup`
— but **never** `rituals` or `completions`. The one "user-scoped documents" case uses
`users/alice/profile/data`, which is governed by the profile block, not block 1. So
block 1's *allow* path is effectively untested for the two collections this app depends
on. A future edit to the exclusion list or to block 1 could silently break SIM.

*Status 2026-09-23:* closed in `backend/firebase/`. The suite covers `rituals` and
`completions`, profile owner-delete, and a sweep of every collection account deletion deletes.
The sweep lists each collection before deleting from it, as `dataReset.ts` does, so a rule that
narrowed `read` to `get` would fail it.

### F3 — The rules suite has never run in CI (verification gap, confirmed)
The rules suite is `describe.skip` unless `FIRESTORE_EMULATOR_HOST` is set
(`firestore-rules.test.ts:16`). No file or workflow step in the backend repo sets that
variable, and CI invokes `npm run test:rules` directly with no `firebase emulators:exec`
wrapper — so the self-hosted runner never has an emulator to point at.

Confirmed from the CI log of `main` run
[`30789475476`](https://github.com/feeling-mindful/feeling-mindful-backend/actions/runs/30789475476)
(2026-08-03), which shows both the `npm test` step and the dedicated step skipping the
file:

```
src/__tests__/firestore-rules.test.ts (9 tests | 9 skipped)
...
##[group]Run npm run test:rules
> goodparts-functions@1.0.0 test:rules
 Test Files  1 skipped (1)
      Tests  9 skipped (9)
...
Tests  1330 passed | 9 skipped (1339)
```

Reproduced locally too (`env -u FIRESTORE_EMULATOR_HOST npm run test:rules` → `9 skipped
(9)`, exit 0). The "Run Firestore rules tests" step has therefore been green while
testing nothing. Fix in SIM-209 Task 4: wrap the step in
`firebase emulators:exec --only firestore`, which starts the emulator, sets
`FIRESTORE_EMULATOR_HOST`, and runs the suite for real (verified locally: 10 tests run
and pass).

*Status 2026-09-23:* closed in `backend/firebase/`. `backend-firebase.yml` runs the suite
under `emulators:exec` with a `demo-` project, and `npm run test:rules` now fails instead of
skipping when no emulator is running.

### F4 — Cross-app isolation rests on uids alone (architectural risk)
Rules are uid-scoped with no app/tenant namespace. SimpleRituals and the sibling IFS app
share the `users/{uid}` tree in `goodparts-prod`. In one Firebase project the same
Apple/Google identity resolves to the **same** Firebase uid, so a person linked in both
apps would have a single uid whose `rituals`/`completions`/`profile` are reachable by the
other app's client. Additionally, `match /users/{userId}/{sub1}/{doc1}/{sub2}/{doc2}`
(lines 25–27) grants owner read/write on **any** two-deep path with no exclusion list, so
the `profile`/`rateLimits` server-field lock can be bypassed by nesting. Both are
architectural and are tracked by the sibling team's **FMA-71** (Firebase backend
multi-app scoping, ADR-0004) and **FMA-72** (Firestore: named databases for new apps).
This audit records and links the risk; it does not re-architect the shared project here.

*Status 2026-09-23:* the nesting bypass is closed in `backend/firebase/firestore.rules`,
which applies the same server-only exclusions to the two-deep matcher, but only once that
source is deployed. Scoping by uid alone remains.

### F5 — Profile owner-delete lets the owner reset the server-managed fields (recorded, latent)
Account deletion deletes `users/{uid}/profile/*` from the client, so
`backend/firebase/firestore.rules` gives the owner `allow delete` there. The create rule only
refuses server-only keys that are present. So an owner can delete a profile holding
`trialEntriesUsed: 5` and create it again without the field, which resets it to absent.
`subscriptionStatus` can be dropped the same way but never granted, because create still
refuses the key. The emulator suite pins this in "lets the owner reset the server-managed
profile fields by deleting and re-creating the profile".

It is latent today. Nothing reads these fields: the GoodParts functions were deleted on
2026-09-23, the RevenueCat webhook was not restored (root decision 018), and no current client
reads them from Firestore. The rules are therefore no longer described as the paywall or
cost-cap gate. Before the webhook or any quota function comes back, the state it enforces must
move where a client cannot delete it, such as a server-only subcollection like `rateLimits`.
Narrowing the delete rule is not the fix. Profiles the webhook once wrote may still carry the
fields, and a narrower rule would block exactly those people from deleting their accounts.

## Linked issues

- SIM-209 — this audit's parent issue
- SIM-212 — the rules and the Apple revoke function restored to the monorepo's `backend/firebase/`
- FMA-71 — Firebase backend multi-app scoping (ADR-0004)
- FMA-72 — Firestore: named databases for new apps
- Decision: `context/decisions/027-firestore-rules-custody-and-testing.md` (superseded)
- Decision: `context/decisions/028-rules-and-revoke-function-in-backend-firebase.md`
