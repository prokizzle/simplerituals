# Decision: Serialize writes per target, deadline every write, and order destructive replaces write-before-delete

## Context
Rapid taps produce overlapping writes to the same completion document or the same
window's order, and concurrent writes can land out of order so an older state
overwrites a newer one. `SPEC.md` V17 requires that "rapid writes serialize latest
state"; V18 requires "postpone success → order persisted atomically … ⊥ partial remote
order."

Worse, Firestore's JS SDK runs on an in-memory cache under React Native. The header
comment in `src/store/writeTimeout.ts` spells out the consequence: a write issued
while offline "never settles: it stays pending until connectivity returns and is lost
outright if the app is killed first. Without a deadline the store's `await` hangs
forever, which strands the ritual editor sheet with its Cancel button disabled."
`src/store/packOperations.ts` records the same failure for onboarding: "a first run
offline strands the user on the onboarding Done screen forever and blocks every later
loadRituals for the rest of the session."

## Decision
**A keyed promise-chain queue.** `src/store/completionWriteQueue.ts` is thirteen lines:

```ts
const queues = new Map<string, Promise<void>>();

export function enqueueCompletionWrite(key: string, write: () => Promise<void>): Promise<void> {
  const previous = queues.get(key) ?? Promise.resolve();
  const queued = previous.catch(() => {}).then(write);
  queues.set(key, queued);
  return queued.finally(() => {
    if (queues.get(key) === queued) queues.delete(key);
  });
}
```

Completion writes key on `` `${uid}_${dayId}_${window}` ``, with the day fixed at the tap
(`recordCompletionChange`, SIM-238); order
writes key on `` `${uid}_ritual-order_${timeSegment}` `` (`postponeRitual`). The queued
order task re-reads current state at execution time — inside the callback it calls
`get().rituals` again and recomputes `moveRitualToEnd` from that.

**Every durable write is deadlined.** `withWriteTimeout(operation, timeoutMs =
WRITE_TIMEOUT_MS)` races the operation against a `setTimeout` that rejects with a
dedicated `WriteTimeoutError`; `WRITE_TIMEOUT_MS = 10_000`. It wraps
`writeRitualOrder`, `writeRitual`, `deleteRitualOp`, `writeCompletion`, and each
`setDoc` inside `executeSwitchToPack`.

**A window's positions commit atomically.** `writeRitualOrderFirebase` in
`src/firebase/writes.ts` opens a Firestore `writeBatch(db)`, `batch.set`s every ritual
at its new index, and commits once — "Persist a complete window order atomically so
positions cannot split."

**Pack switching writes new before deleting old.** `executeSwitchToPack` writes each
new ritual first ("Write new rituals FIRST — if this fails, old rituals are still
intact."), then best-effort writes the active pack id
(`await withWriteTimeout(setDoc(...profile/data..., { merge: true })).catch(() => {})`),
then best-effort deletes every current ritual whose id is not in `newIds`
(`deleteDoc(...).catch(() => {})`). `src/backend/switchPack.ts` notes both backend
implementations "preserve the crash-safe ordering (new writes before old deletes)".

## Rationale
Per-key rather than global serialization keeps unrelated windows and days independent
while making same-target writes strictly ordered — last tap wins, the only correct
outcome for a toggle, and exactly V17's "rapid writes serialize latest state".
Swallowing the predecessor's rejection with `previous.catch(() => {})` is what lets a
retry after an offline failure still run and carry the latest state; without it one
failed link would poison every subsequent write on that key.

Converting an unsettleable promise into an ordinary rejection lets the existing
rollback-plus-message path handle it. The `writeTimeout.ts` header states the goal:
"Racing every write against a deadline turns that hang into the ordinary failure the
store already handles — optimistic rollback plus a 'couldn't save' message — so the
user keeps a usable app and an honest answer."

Positions are only meaningful as a set. A partial write produces duplicate or gapped
`position` values that `fetchRituals`'s `sort((a, b) => (a.position ?? 0) - (b.position
?? 0))` would resolve arbitrarily on next launch — V18's "⊥ partial remote order".

Writing before deleting means an interrupted pack switch leaves old rituals, new
rituals, or both — never zero.

## Alternatives Considered
- **A single global write lock** — rejected: an offline evening write would stall an
  unrelated morning write behind it.
- **Debouncing taps in the UI** — rejected: it hides rather than orders the problem, and
  a debounce window is a guess.
- **Firestore transactions** — rejected: they do not order two independent client writes
  by tap order, and they do not address the never-settling-promise hang at all.
- **Checking connectivity before writing** — rejected: racy, and a slow-but-reachable
  backend still hangs; the deadline covers both.
- **Delete-then-write on pack switch** — rejected: an interruption between the two steps
  wipes the list.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Feature: Curated ritual sets](../intent/feature-ritual-packs.md)
- [Decision: Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](004-optimistic-store-state-and-derived-reads.md)
- [Decision: Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](003-derived-day-completion-model.md)
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Decision: Setup leads with the person's own ritual, and guards the destructive starter-list write twice](015-onboarding-custom-first-with-destructive-guard.md)
- [Pattern: Keyed promise-chain write queue with a deadline on every write](../knowledge/patterns/keyed-promise-write-queue.md)
- [Pattern: Optimistic update, await the write, roll back merge-aware](../knowledge/patterns/optimistic-write-rollback.md)
- [Pattern: Crash-safe replace — write all new, then best-effort remove old](../knowledge/patterns/write-new-before-delete-old.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
