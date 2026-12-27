# Firestore Rules UID-Scoping Verification (SIM-209) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use the `subagent-driven-development` (recommended) or `executing-plans` skill to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Every task includes Dependencies, Verification, Approval Gate, and Linear Sync.

**Goal:** Prove that every Firestore document SimpleRituals writes is readable and writable only by its owning uid, decide where the rules live and how they are tested, and close the coverage gap that leaves this promise unverified.

**Architecture:** This is a verification + decision task, not a feature build. The rules are owned by `feeling-mindful-backend` (deployed to the shared `goodparts-prod` project) and already have a Vitest rules suite in that repo's CI. This plan (1) confirms the deployed rules match the source, (2) records a per-collection scoping matrix plus a cross-app isolation finding, (3) records an ADR for rules custody/testing, and (4) adds the missing `rituals`/`completions` cases to the backend rules suite so the guarantee is enforced, not just asserted.

**Tech Stack:** Firestore Security Rules v2, `@firebase/rules-unit-testing` + Firestore emulator, Vitest. The app repo is Expo SDK 57 / React Native / TypeScript but **no app runtime code changes in this plan**.

---

## Background (evidence already gathered)

Every SimpleRituals Firestore path lives under the signed-in uid. There is no `collectionGroup` query and no other collection root:

| Collection | Written by | Read by |
|---|---|---|
| `users/{uid}/rituals/{ritualId}` | `src/firebase/writes.ts:34,39,51`, `src/store/packOperations.ts:31,43` | `src/store/ritualLoadOperations.ts:14` |
| `users/{uid}/completions/{dateId}_{timeOfDay}` | `src/firebase/writes.ts:21`, `src/firebase/accountMigration.ts:164` | `src/store/completionOperations.ts:20` |
| `users/{uid}/profile/data` | `src/store/packOperations.ts:37` (`setDoc(..., {merge:true})`), `src/firebase/accountMigration.ts:171` | `src/store/ritualLoadOperations.ts:33` |

- App project id fallback is `goodparts-prod` (`src/firebase/config.ts:18`).
- Rules source of truth: `~/repos/feeling-mindful/feeling-mindful-backend/firestore.rules` (86 lines). Deploy target is hardcoded in `functions/package.json` (`--project goodparts-prod`); `firebase.json` uses database `(default)`.
- The rules that govern these three collections:
  - `match /users/{userId}/{subcollection}/{docId}` → owner-only **unless** the subcollection is one of `insights`, `profile`, `rateLimits`, `rcWebhookEvents` (lines 19–22). `rituals` and `completions` are **not** excluded → owner-only. ✅
  - `match /users/{userId}/profile/{profileDoc}` → owner read; create/update blocked only for the server-managed keys `subscriptionStatus`, `trialEntriesUsed`, `subscriptionUpdatedAt`, `subscriptionExpiresAt`, `lastForecastNotified` (lines 32–38). SIM writes `{ activePackId }`, so it complies. ✅
- Backend rules tests already exist: `feeling-mindful-backend/functions/src/__tests__/firestore-rules.test.ts`, run by `npm run test:rules` in `.github/workflows/ci.yml`.
- **Coverage gap:** that suite exercises `profile`, `rateLimits`, `insights`, `entries/{id}/parts|persons` and `collectionGroup`, but **never** `rituals` or `completions`. The one "user-scoped documents" test uses `profile/data`, which is handled by the profile rule — so the generic block-1 *allow* path is effectively untested for SIM's collections.
- **Possible CI gap:** the rules suite is `describe.skip` unless `FIRESTORE_EMULATOR_HOST` is set (test file line 16). No repo file or workflow step sets it, and CI invokes `npm run test:rules` directly with no `firebase emulators:exec` wrapper. On the self-hosted runner this may be set as ambient env — or the suite may be silently skipping and reporting green.
- **Cross-app finding:** rules are uid-scoped only; there is no app/tenant namespace. The shared `users/{uid}` tree means isolation between SimpleRituals and the sibling IFS app rests entirely on uids differing. Same Apple/Google identity in the same Firebase project resolves to the **same** Firebase uid, so a person linked in both apps could have one uid whose `rituals`/`completions`/`profile` are reachable by the other app's client. Also, `match /users/{userId}/{sub1}/{doc1}/{sub2}/{doc2}` (lines 25–27) grants owner read/write on **any** 2-deep path with no exclusion list, so the `profile`/`rateLimits` server-field lock can be bypassed by nesting. Both are architectural, tracked by sibling team issues **FMA-71** (`Firebase backend multi-app scoping (ADR-0004)`) and **FMA-72** (`Firestore: named databases for new apps`).

## The decision to record (Task 3)

**Recommendation:** `feeling-mindful-backend` remains the single source of truth for `firestore.rules` **and** for rules tests (it owns the deploy and already runs them in CI). This repo does **not** vendor a copy — a copy would drift and rot. Instead:
1. This repo keeps a linked audit record (`docs/security/firestore-rules-audit.md`) so the posture is auditable from the app side.
2. The backend suite gains explicit `rituals`/`completions` block-1 cases, so SIM's guarantee is enforced where the rules are changed.
3. The CI-skip question is resolved so "rules tests passed" is a real signal, not a `describe.skip`.
4. The cross-app isolation risk is recorded and linked to FMA-71/FMA-72 rather than re-solved here.

Alternative considered: vendor `firestore.rules` into this repo with emulator tests + a checksum drift guard. Rejected as the default because two copies of a security artifact is the classic drift hazard, and the backend repo is the natural place a rules change is made and reviewed; recorded in the ADR as the fallback if backend CI cannot be trusted.

## File Structure

- Create: `docs/security/firestore-rules-audit.md` — the durable verification record (matrix + findings + linked evidence).
- Create: `context/decisions/027-firestore-rules-custody-and-testing.md` — the ADR.
- Modify: `context/evolution/changelog.md` — append the change.
- Modify (may be a no-op): `context/intent/feature-trustworthy-sync-and-startup.md` — only if wording implies guarantee without evidence.
- Modify (cross-repo, gated): `~/repos/feeling-mindful/feeling-mindful-backend/functions/src/__tests__/firestore-rules.test.ts` — add SIM collection cases.
- Modify (cross-repo, gated): `~/repos/feeling-mindful/feeling-mindful-backend/.github/workflows/ci.yml` — only if Task 4 proves the suite skips.

---

### Task 1: Confirm the deployed rules match the source of truth

**Files:**
- Create: `docs/security/firestore-rules-audit.md` (start it here; Task 2 fills it out)
- Read (external): the deployed rules for `goodparts-prod`; cross-check against `~/repos/feeling-mindful/feeling-mindful-backend/firestore.rules`

**Dependencies:** None

**Verification:** A saved copy of the deployed rules whose Firestore-relevant text diffs clean against the repo `firestore.rules`.

**Approval Gate:** Pause if no gcloud credentials for `goodparts-prod` are available — the human must paste the deployed rules from the Firebase console (Firestore → Rules). Do not proceed on the repo copy alone; the whole point is to check the *deployed* state.

**Linear Sync:** Comment on SIM-209 with the deployed ruleset name/update time (or the console paste) and the diff result.

- [ ] **Step 1: Fetch the active Firestore release**

```bash
TOKEN=$(gcloud auth print-access-token)
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://firebaserules.googleapis.com/v1/projects/goodparts-prod/releases" \
  | jq -r '.releases[] | select(.name|test("cloud.firestore")) | [.name, .rulesetName, .updateTime] | @tsv'
```

Expected: one row for the Firestore release, e.g. `projects/goodparts-prod/releases/cloud.firestore` plus a `projects/.../rulesets/<id>` and an update timestamp.

- [ ] **Step 2: Fetch that ruleset's source**

```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://firebaserules.googleapis.com/v1/<rulesetName>" \
  | jq -r '.source.files[] | .content' > /tmp/deployed-firestore.rules
wc -l /tmp/deployed-firestore.rules
```

- [ ] **Step 3: Diff deployed against the repo source**

```bash
diff -u ~/repos/feeling-mindful/feeling-mindful-backend/firestore.rules /tmp/deployed-firestore.rules && echo "IN SYNC"
```

Expected: `IN SYNC`. If it differs, **stop** — the repo copy is not what protects production; record the diff and treat the deployed text as the artifact under audit.

- [ ] **Step 4: Start the audit doc with the deployed artifact**

Create `docs/security/firestore-rules-audit.md` with the ruleset id, `updateTime`, the `diff` result, and the full deployed rules in a fenced block. Commit.

```bash
git add docs/security/firestore-rules-audit.md
git commit -m "docs(security): record deployed Firestore rules for SIM-209 audit"
```

---

### Task 2: Record the uid-scoping matrix and cross-app finding

**Files:**
- Modify: `docs/security/firestore-rules-audit.md`
- Read: `src/firebase/writes.ts`, `src/store/packOperations.ts`, `src/store/ritualLoadOperations.ts`, `src/store/completionOperations.ts`, `src/firebase/accountMigration.ts`, `src/firebase/dataReset.ts`

**Dependencies:** Task 1

**Verification:** Every row in the inventory table names the exact `file:line` that writes/reads it, and a one-line pass/fail with the matching rule line.

**Approval Gate:** none

**Linear Sync:** Comment a link to the committed doc on SIM-209.

- [ ] **Step 1: Add the scoping matrix**

Append a table to `docs/security/firestore-rules-audit.md`: collection | writing call site(s) | reading call site(s) | governing rule (line) | verdict. Verdicts must be one of owner-only / server-only / shared-content, and there must be **no unexplained row**.

- [ ] **Step 2: State the two "not covered" facts explicitly**

Add a subsection recording:
1. No rule contains `allow read, write: if true` on any `users/*` path; the only permissive rules are authenticated reads on `meditations`/`courses`/`chunks`/`chunkSubtypes`/`systemPrompts`, which SIM never writes.
2. The block-1 *allow* path is not exercised by any existing test for a normal subcollection (the suite's "user-scoped" case uses `profile`, governed by a different block). This is why Task 4 exists.

- [ ] **Step 3: Record the cross-app isolation finding**

Append the finding from Background: uid-only scoping, shared `users/{uid}` namespace, provider-identity collision risk with the sibling app, and the nested-path bypass of the exclusion list. Link `FMA-71` and `FMA-72` by identifier and state the decision boundary: SIM records and links; it does not re-architect the shared project here.

- [ ] **Step 4: Commit**

```bash
git add docs/security/firestore-rules-audit.md
git commit -m "docs(security): uid-scoping matrix and cross-app isolation finding (SIM-209)"
```

---

### Task 3: Write the rules-custody and testing ADR

**Files:**
- Create: `context/decisions/027-firestore-rules-custody-and-testing.md`

**Dependencies:** Task 2

**Verification:** ADR follows the existing shape (`Context` / `Decision` / `Rationale` / `Alternatives Considered` / `Outcomes` / `Related` / `Status`) and names the rejected alternative (vendoring + drift guard) with its reason.

**Approval Gate:** Confirm the recommendation with Nick before Task 4 edits another repo. If they prefer vendoring, Task 4 becomes the drift-guard variant instead.

**Linear Sync:** Comment the ADR path on SIM-209; this is the "decision recorded" acceptance criterion.

- [ ] **Step 1: Write the ADR**

State the decision from "The decision to record" above. Include the exact ownership boundary: rules + rules tests live in `feeling-mindful-backend`; SIM holds only the linked audit and the ADR. Add the fallback trigger: if Task 4 proves backend CI silently skips the rules suite and cannot be fixed, adopt the vendored-copy-plus-drift-guard alternative.

- [ ] **Step 2: Cross-link**

Add `Related` links from ADR 027 to `006-backend-facade-behind-flag.md`, `007-firebase-ships-supabase-gated-off.md`, `002-anonymous-first-auth-with-optional-linking.md`, and the audit doc. Add a `Related` line to ADR 007 and ADR 002 pointing at 027.

- [ ] **Step 3: Commit**

```bash
git add context/decisions/027-firestore-rules-custody-and-testing.md context/decisions/007-firebase-ships-supabase-gated-off.md context/decisions/002-anonymous-first-auth-with-optional-linking.md
git commit -m "docs(adr): rules custody and testing decision (SIM-209)"
```

---

### Task 4: Close the coverage gap in the backend rules suite

**Files:**
- Modify (cross-repo): `~/repos/feeling-mindful/feeling-mindful-backend/functions/src/__tests__/firestore-rules.test.ts`
- Modify (cross-repo, only if Step 4 proves a skip): `~/repos/feeling-mindful/feeling-mindful-backend/.github/workflows/ci.yml`

**Dependencies:** Task 3 (and the approval gate above)

**Verification:** `npm run test:rules` shows the two new tests as **passed, not skipped**, and they fail if block 1's owner check is loosened.

**Approval Gate:** This edits the shared backend repo and a security test. Pause for Nick before pushing to that repo.

**Linear Sync:** Comment the backend PR/commit link on SIM-209; it is the "how they get tested" evidence.

- [ ] **Step 1: Add the SIM block-1 positive-path tests**

Append inside the `describeWithFirestoreEmulator` block, following the existing helper style (`seedFirestore`, `expectPermissionDenied`):

```ts
it("keeps ritual and completion documents scoped to the owning user", async () => {
  await seedFirestore("users/alice/rituals/morning-1", { id: "morning-1", timeOfDay: "morning" });
  await seedFirestore("users/alice/completions/2026-09-21_morning", { dateId: "2026-09-21", timeOfDay: "morning", completedIds: [] });

  const aliceDb = testEnv.authenticatedContext("alice").firestore();
  const bobDb = testEnv.authenticatedContext("bob").firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  await assertSucceeds(aliceDb.doc("users/alice/rituals/morning-1").get());
  await assertSucceeds(aliceDb.doc("users/alice/rituals/morning-1").set({ id: "morning-1", timeOfDay: "morning", position: 0 }));
  await assertSucceeds(aliceDb.doc("users/alice/completions/2026-09-21_morning").set({ dateId: "2026-09-21", timeOfDay: "morning", completedIds: ["morning-1"] }));

  await expectPermissionDenied(bobDb.doc("users/alice/rituals/morning-1").get());
  await expectPermissionDenied(bobDb.doc("users/alice/rituals/morning-1").set({ id: "x" }));
  await expectPermissionDenied(bobDb.doc("users/alice/completions/2026-09-21_morning").get());
  await expectPermissionDenied(anonDb.doc("users/alice/rituals/morning-1").get());
});
```

- [ ] **Step 2: Prove the test is load-bearing**

Temporarily change block 1 in a scratch copy of `firestore.rules` to `allow read, write: if true;`, point `initializeTestEnvironment` at it, and confirm the new test **fails**. Revert. (Do not commit the loosened rules.)

- [ ] **Step 3: Run the suite with the emulator**

```bash
cd ~/repos/feeling-mindful/feeling-mindful-backend/functions
firebase emulators:exec --only firestore --project goodparts-prod 'npm run test:rules'
```

Expected: `firestore security rules` tests run with **0 skipped**, including the new case.

- [ ] **Step 4: Resolve the CI-skip question**

If the CI job runs `npm run test:rules` with `FIRESTORE_EMULATOR_HOST` unset, the suite skips. Confirm by checking the last CI run's test output for the rules suite name (skipped suites print no test names). If it is skipping, change the step to wrap the command in the emulator:

```yaml
      - name: Run Firestore rules tests
        run: firebase emulators:exec --only firestore --project goodparts-prod 'npm run test:rules'
```

Otherwise record in the ADR that the self-hosted runner supplies the variable. Do not leave this ambiguous.

- [ ] **Step 5: Commit and open the backend PR**

```bash
git add functions/src/__tests__/firestore-rules.test.ts
git commit -m "test(rules): cover rituals and completions uid scoping"
```

Push and open a PR in `feeling-mindful-backend` (bottom-up Graphite hazard note in AGENTS.md applies to stacks; a single PR is fine).

---

### Task 5: Update the Context Mesh

**Files:**
- Modify: `context/evolution/changelog.md`
- Modify: `context/intent/feature-trustworthy-sync-and-startup.md` (only if needed)
- Modify: `context/decisions/027-firestore-rules-custody-and-testing.md` (Outcomes)

**Dependencies:** Tasks 1–4

**Verification:** Changelog entry names SIM-209 and links the ADR + audit; `npm run lint`/`typecheck`/`test` stay green (no app code changed, so they should be untouched).

**Approval Gate:** none

**Linear Sync:** Final summary comment on SIM-209.

- [ ] **Step 1: Append the changelog entry**

Add a `### Verified, not changed` / `### Learned` style entry matching the file's existing voice: the uid-scoping verdict, the backend-owned rules decision, the coverage gap closed, and the cross-app finding linked to FMA-71/FMA-72.

- [ ] **Step 2: Check the feature file for over-claiming**

Read `feature-trustworthy-sync-and-startup.md`. If it asserts data isolation as guaranteed without a verification reference, add a pointer to the audit doc. If it is silent on infrastructure, leave it — do not inject architecture into a feature file (AGENTS.md rule).

- [ ] **Step 3: Record ADR outcomes and commit**

```bash
git add context/evolution/changelog.md context/decisions/027-firestore-rules-custody-and-testing.md context/intent/feature-trustworthy-sync-and-startup.md
git commit -m "docs(context): record SIM-209 rules verification outcome"
```

---

### Task 6: Update Linear

**Dependencies:** Tasks 1–5

**Verification:** SIM-209 has a comment containing the audit doc, ADR, backend test PR, and the cross-app finding; its state has moved out of Triage.

**Approval Gate:** Confirm the state target with Nick (In Review vs Done). The issue is a verification task, so Done is reasonable once the audit + decision + tests land; if the cross-app risk is judged material, keep a follow-up issue open and link it.

**Linear Sync:** This task *is* the sync.

- [ ] **Step 1: Comment the outcome** on SIM-209 with: deployed ruleset + update time, the uid-scoping matrix verdict, links to `docs/security/firestore-rules-audit.md`, ADR 027, and the backend test PR, plus the cross-app finding and its FMA-71/FMA-72 links.
- [ ] **Step 2: Set the state** (e.g. In Review) and, if the cross-app risk needs tracking here, create a follow-up SIM issue that references this audit and FMA-71/FMA-72 rather than duplicating them.
- [ ] **Step 3: Tick the acceptance criteria** in the issue body (deployed rules pasted/linked, uid-scoping confirmed, decision recorded).

---

## Self-Review

- **Issue coverage:** "Deployed rules reviewed and pasted or linked" → Tasks 1–2. "uid-scoping confirmed for every collection this app writes" → Task 2 matrix (all three collections named with call sites). "A decision recorded on where the rules live and how they get tested" → Task 3 ADR + Task 4 tests. All three acceptance criteria are mapped.
- **Placeholder scan:** every task has real commands and file paths; the only conditional is the CI-wrapper change in Task 4 Step 4, which is explicitly resolved by evidence rather than left as TBD.
- **Type/name consistency:** collection names (`rituals`, `completions`, `profile/data`) and rule line references match the files read during planning; the ADR number 027 is the next free number after 026.
- **Scope discipline:** no app runtime code is touched; the cross-app architecture risk is recorded and linked, not re-solved (that belongs to FMA-71/FMA-72).

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-21-firestore-rules-uid-scoping.md`. Two execution options:

1. **Inline execution** — work the tasks in this session with approval stops at Task 1 (credentials), Task 3 (decision confirmation), and Task 4 (cross-repo push). Recommended here: the task is cross-repo and gate-heavy, and each gate needs a human decision.
2. **Subagent-driven** — dispatch a fresh subagent per task with review between tasks. Better if you want the verification steps run in parallel, but the gating still needs you.

Which approach?
