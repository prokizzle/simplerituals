# Pattern: Staged durable journal with restore, existing-first merge and read-back verification

## Description

A multi-step irreversible operation persists a staged journal to device storage before its first
destructive step, and advances the stage after each one.

A `switched` boolean tracks the point of no return: failures before it restore from the journal,
failures after it deliberately leave the journal in place so a later launch can resume.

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

Model the journal with an explicit `stage` union plus everything needed to undo or finish.

Snapshot → save (stage 1) → destructive step → save (stage 2) → irreversible step setting
`switched = true` → save (stage 3 plus destination) → merge → write → read back and verify → clear.

`catch { if (!switched) await restore(journal); throw error; }`

Re-create the journal immutably at each stage. On load, validate with a hand-written type guard and
discard anything invalid.

Verify by **containment, not equality** — normalize recursively (sort object keys) before
stringifying, build a `Map` of actual documents by id, and assert `expected.every(...)` so
documents another device added concurrently do not produce a false failure.

## Example

```typescript
// src/firebase/accountLinking.ts
async function switchToExistingAccount(
  credential: AuthCredential,
  sourceUid: string,
): Promise<LinkOutcome> {
  const snapshot = await readAccountSnapshot(sourceUid);
  let journal: MigrationJournal = { sourceUid, snapshot, stage: 'snapshotted' };
  await saveMigrationJournal(journal);
  let switched = false;
  try {
    await deleteAllUserData(sourceUid);
    journal = { ...journal, stage: 'source-deleted' };
    await saveMigrationJournal(journal);
    const { user } = await signInWithCredential(auth, credential);
    switched = true;
    journal = { ...journal, stage: 'switched', destinationUid: user.uid };
    await saveMigrationJournal(journal);
    await finishAccountMigration(user.uid, journal);
    return { status: 'switched', uid: user.uid };
  } catch (error) {
    if (!switched) await restoreMigrationSource(journal);
    throw error;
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

- `src/firebase/accountLinking.ts` — owns the staged sequence and the `switched` point of no
  return; the ordinary link path falls through to it only on a credential collision.
- `src/firebase/accountLinking.test.ts` — asserts the ordering and that a pre-switch failure
  restores while a post-switch failure retains the journal.
- `src/firebase/accountMigration.ts` — journal shape, type guard, snapshot read/write, the
  existing-first ritual merge, the completion-id union, and containment verification.
- `src/firebase/accountMigration.test.ts` — covers merge precedence, position re-derivation and
  the concurrent-extra-document case that containment must tolerate.
- `src/firebase/accountMigrationFlow.ts` — `restoreMigrationSource`, `finishAccountMigration` (which
  also rebinds purchases before clearing), and the startup `resumePendingAccountMigration`.
- `src/backend/auth.ts` — the session facade that startup calls, which is where a pending
  migration gets picked back up.

## Related

- [A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](../../decisions/008-durable-migration-journal-and-merge.md)
- [Firestore remains the production backend; the alternate backend ships hard-disabled](../../decisions/007-firebase-ships-supabase-gated-off.md)
- [Returning-account restore and merge](../../intent/feature-returning-account-restore.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
