# Pattern: Staged durable journal with restore, existing-first merge and read-back verification

## Description

A multi-step irreversible operation persists a staged journal to device storage before its first
destructive step, and advances the stage after each one.

Anything that can be done without destroying data is done before the first destructive step. For an
account switch, that means proving the destination sign-in, which can fail for reasons nobody
controls.

The point of no return is read from live state, not from a flag. For an account switch, that state is
whose session the app holds. Failures before it restore from the journal. Failures after it
deliberately leave the journal in place so a later launch can resume.

The merge treats one side as authoritative — keeping its records and order, appending only ids
unique to the other side, re-deriving positions, unioning set-valued fields — and the journal is
only cleared after the destination has been read back and every expected document confirmed present
and field-identical.

## When to Use

Any operation that moves user data between two owners, deletes a source before a destination is
confirmed, or spans an authentication change — especially where a transaction is impossible because
the writes span two security-rule scopes.

Pair with a resume entry point called on every startup, and shape validation on load so a corrupt
journal cannot brick launch. Never clear a recovery record on the strength of a resolved write
promise alone.

## Pattern

Model the journal with an explicit `stage` union plus everything needed to undo or finish. Record
the destination on the first save, so a resume can never apply the data to anyone else.

Prove the destination (nothing to undo if it fails) → settle any journal already pending → snapshot
→ save (stage 1, destination recorded) → destructive step → save (stage 2) → irreversible step →
save (stage 3) → merge → write → read back and verify → clear.

The journal is one key. A failed restore leaves the only full copy of the data in it, so a new run
settles it first (restore or finish, exactly as startup would) and refuses to start while one it
cannot settle remains. Every read the sequence relies on (snapshot, delete enumeration, merge,
verify) must reach the server: a cache read that resolves empty offline turns into an empty
journal and a silent orphan.

In the `catch`, ask the live state which side of the irreversible step you are on. For an account
switch, compare the session's uid with the destination: before the step, restore; after it, retry
forward and keep the journal. The one special case is a rejected adopt that changed the in-memory
session but failed to persist it: try to roll the auth session back to the source uid. If that
rollback returns the live session to the source but still rejects, restore immediately **without
clearing the journal** so startup can still resolve whichever auth session actually persisted. If
the live session stays on the destination, finish the merge and rebind the store to that
destination session, again keeping the journal. A flag set after the step's promise resolves is
wrong whenever the step takes effect and then rejects.

When a retained journal leaves the source session usable again, the journal's snapshot must stop
being historical. Refresh it from the restored source account before the user can edit again, and
refresh it again after later successful source-side writes. Otherwise a retry or a destination
cold start replays the old snapshot and overwrites or omits newer source edits.

Those retained-source refreshes must serialize, because the journal is one key and the writes that
trigger a refresh are queued per ritual/completion key. A slower earlier refresh must never save
after a newer one and replace it with stale data. And once the user write itself has committed,
journal maintenance is best-effort with reporting and retry: it must not turn an already-durable
user change into a visible failure or rollback.

Re-create the journal immutably at each stage. On load, validate with a hand-written type guard and
discard anything invalid.

Verify by **containment, not equality** — normalize recursively (sort object keys) before
stringifying, build a `Map` of actual documents by id, and assert `expected.every(...)` so
documents another device added concurrently do not produce a false failure.

## Example

```typescript
// src/firebase/accountSwitch.ts — prove first, then the staged, journalled move
async function moveLibrary(destination: DestinationSession, context: SwitchContext): Promise<SwitchOutcome> {
  const { sourceUid, primary } = context;
  const destinationUid = destination.user.uid;
  await step('pending-journal', context, () => settlePendingJournal(sourceUid));
  const snapshot = await step('source-snapshot', context, () => readAccountSnapshot(sourceUid));
  // The destination is recorded before anything is deleted, so a resume can
  // never apply this library to any other account.
  let journal: MigrationJournal = { sourceUid, destinationUid, snapshot, stage: 'snapshotted' };
  await step('source-snapshot', context, () => saveMigrationJournal(journal));
  try {
    await step('source-delete', context, () => deleteAllUserData(sourceUid));
    journal = { ...journal, stage: 'source-deleted' };
    await step('source-delete', context, () => saveMigrationJournal(journal));
    await step('adopt-session', context, () => updateCurrentUser(primary, destination.user));
    journal = { ...journal, stage: 'switched' };
    await step('merge', context, () => saveMigrationJournal(journal));
    await step('merge', context, () => finishAccountMigration(destinationUid, journal));
    return { status: 'switched', uid: destinationUid };
  } catch (error) {
    if (!(error instanceof AccountLinkError)) throw error;
    // Read the session, not a flag: updateCurrentUser sets the user before it
    // persists it, so a rejected adopt can still have moved the session.
    if (primary.currentUser?.uid === destinationUid) {
      if (error.stage === 'adopt-session') return recoverFailedAdopt(error, journal, context);
      return recoverAfterSwitch(error, destinationUid, journal);
    }
    return restoreSource(error, journal);
  }
}

async function recoverFailedAdopt(
  error: AccountLinkError,
  journal: MigrationJournal,
  context: SwitchContext,
): Promise<SwitchOutcome> {
  const destinationUid = journal.destinationUid ?? context.sourceUid;
  try {
    await updateCurrentUser(context.primary, context.sourceUser);
    return restoreSource(error, journal);
  } catch (revertError) {
    reportHandledError('Account switch revert failed after adopt', revertError);
    if (context.primary.currentUser?.uid === context.sourceUid) {
      return restoreSource(error, journal, false);
    }
    if (context.primary.currentUser?.uid === destinationUid) {
      return recoverAfterSwitch(error, destinationUid, journal, { clearJournal: false });
    }
    throw error;
  }
}

// There is one journal key, and after a failed restore it holds the only full
// copy of a library. Settle it the way the next launch would (restore it to this
// source, or finish a merge owed to this account) before a new snapshot is taken
// and saved over it. One this account cannot settle is left alone, and the
// switch does not start.
async function settlePendingJournal(sourceUid: string): Promise<void> {
  await resumePendingAccountMigration(sourceUid);
  if (await loadMigrationJournal()) {
    throw Object.assign(new Error('Another account switch is still pending'), { code: 'sr/pending-migration' });
  }
}

/* … */
export async function switchToExistingAccount(
  credential: AuthCredential,
  sourceUid: string,
  primary: Auth,
  facts: LinkFacts,
): Promise<SwitchOutcome> {
  const sourceUser = primary.currentUser;
  if (!sourceUser) throw new Error('No authenticated user to switch');
  const context: SwitchContext = { sourceUid, sourceUser, primary, providerId: credential.providerId, facts };
  const destination = await step('destination-sign-in', context, () => signInDetached(primary, credential));
  try {
    return await moveLibrary(destination, context);
  } finally {
    await destination.dispose();
  }
}

// src/firebase/accountMigrationFlow.ts — restore and the startup resume half
export async function restoreMigrationSource(journal: MigrationJournal): Promise<void> {
  await writeAccountSnapshot(journal.sourceUid, journal.snapshot);
  if (!await verifyAccountSnapshot(journal.sourceUid, journal.snapshot)) {
    throw new Error('Could not restore rituals after account switch failed');
  }
  await clearMigrationJournal();
}

export async function resumePendingAccountMigration(uid: string): Promise<void> {
  const journal = await loadMigrationJournal();
  if (!journal) return;
  if (uid === journal.sourceUid) {
    await restoreMigrationSource(journal);
    return;
  }
  if (journal.destinationUid && journal.destinationUid !== uid) return;
  const resumed = { ...journal, destinationUid: uid, stage: 'switched' as const };
  await saveMigrationJournal(resumed);
  await finishAccountMigration(uid, resumed);
}

// src/firebase/accountMigration.ts — the journal shape and existing-first merge
export interface MigrationJournal {
  sourceUid: string;
  destinationUid?: string;
  stage: 'snapshotted' | 'source-deleted' | 'switched';
  snapshot: AccountSnapshot;
}

function mergeRituals(anonymous: SnapshotDocument[], existing: SnapshotDocument[]): {
  documents: SnapshotDocument[]; appended: boolean;
} {
  const existingIds = new Set(existing.map(({ id }) => id));
  const appended = anonymous.filter(({ id }) => !existingIds.has(id));
  const merged = [...existing, ...appended].map((document) => ({
    ...document,
    data: { ...document.data, timeOfDay: ritualWindow(document.data) },
  }));
  const documents = WINDOWS.flatMap((timeOfDay) =>
    merged
      .filter(({ data }) => data.timeOfDay === timeOfDay)
      .map((document, position) => ({
        ...document,
        data: { ...document.data, position },
      })),
  );
  return { documents, appended: appended.length > 0 };
}

// Verification by containment, over normalized (key-sorted) documents
function containsDocuments(actual: SnapshotDocument[], expected: SnapshotDocument[], uid?: string): boolean {
  const byId = new Map(actual.map(({ id, data }) => [id, data]));
  return expected.every(({ id, data }) =>
    JSON.stringify(normalized(byId.get(id))) === JSON.stringify(normalized(uid ? { ...data, uid } : data)),
  );
}

// A corrupt journal is discarded rather than bricking launch
export async function loadMigrationJournal(): Promise<MigrationJournal | null> {
  const raw = await AsyncStorage.getItem(JOURNAL_KEY);
  if (!raw) return null;
  try {
    const journal: unknown = JSON.parse(raw);
    if (isMigrationJournal(journal)) return journal;
  } catch {
    // Invalid journals are discarded below so startup can recover.
  }
  await clearMigrationJournal();
  return null;
}
```

## Files Using This Pattern

- `src/firebase/accountSwitch.ts` — owns the staged sequence. It proves the destination first
  (`signInDetached` in `src/firebase/destinationSession.ts`), and it reads the point of no return
  from the session. The ordinary link path in `src/firebase/accountLinking.ts` reaches it only on a
  credential collision, and only with a credential that has not been spent.
- `src/firebase/accountSwitch.test.ts` — asserts the order (proof < snapshot < delete < adopt <
  merge) and the journal stages. It also covers each failure point: a pre-adopt failure restores,
  and a post-adopt failure retries forward and keeps the journal.
- `src/firebase/accountSwitch.retry.test.ts` — a retry after a failed restore, through the real
  switch and resume flow over an in-memory server: the journalled library reaches the destination
  whole, and a settle that fails again deletes nothing.
- `src/firebase/accountLinking.sdk.test.ts` — the same sequence through the real Firebase Auth SDK,
  with a server that refuses a replayed Apple token.
- `src/firebase/accountMigration.ts` — journal shape, type guard, server-only snapshot read, write, the
  existing-first ritual merge, the completion-id union, and containment verification.
- `src/firebase/accountMigration.test.ts` — covers merge precedence, position re-derivation and
  the concurrent-extra-document case that containment must tolerate.
- `src/firebase/accountMigrationFlow.ts` — `restoreMigrationSource`, `finishAccountMigration` (which
  also rebinds purchases before clearing), and the startup `resumePendingAccountMigration`.
- `src/firebase/accountMigrationFlow.test.ts` — the resume half. It restores when the app starts as
  the source and finishes when it starts as the recorded destination, and it leaves any other
  account's journal pending.
- `src/backend/auth.ts` — the session facade that startup calls, which is where a pending
  migration gets picked back up.

## Related

- [A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](../../decisions/008-durable-migration-journal-and-merge.md)
- [A known credential switches with the conflict's pendingToken, and the destination is proven before the source is deleted](../../decisions/029-pending-token-switch-and-proven-destination.md)
- [Anti-pattern: Re-sending a credential after a failed link](../anti-patterns/re-sending-a-credential-after-a-failed-link.md)
- [Firestore remains the production backend; the alternate backend ships hard-disabled](../../decisions/007-firebase-ships-supabase-gated-off.md)
- [Returning-account restore and merge](../../intent/feature-returning-account-restore.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them. Updated 2026-09-24 (SIM-218,
  decision 029). The switch now proves the destination before its first destructive step, and it
  reads the point of no return from the session instead of a `switched` flag. The example was
  re-copied from `src/firebase/accountSwitch.ts`. Updated again the same day (SIM-218 review round 1): the settle
  step and server-only reads, with the example re-copied.
