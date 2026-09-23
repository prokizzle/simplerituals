# Pattern: Keyed promise-chain write queue with a deadline on every write

## Description

A module-level map from key to tail promise. Each task chains onto the tail for its key, swallowing
the predecessor's rejection so one failure does not cancel everything behind it, and the entry is
removed when the tail settles. Different keys run concurrently; the same key runs strictly in call
order.

Every durable write is separately raced against a deadline, so an offline promise that never
settles becomes an ordinary rejection the existing failure path already handles.

## When to Use

When rapid actions can produce overlapping writes to the same record and last-write-wins must mean
last-tap-wins. Pick a key identifying the *write target*, not the user.

Wrap the deadline around any promise that can legitimately never settle, at the store/action layer
rather than inside each backend function, so the whole facade is covered uniformly.

## Pattern

Chain with `previous.catch(() => {}).then(write)`, store the chained promise back into the map, and
clean up in `finally` only if the map still points at this promise.

Have the queued task re-read current state at execution time rather than closing over a snapshot
captured at enqueue time — that is what makes serialization mean anything.

For the deadline: export the value as a named constant, define a distinct `Error` subclass so
callers can tell timeout from failure, clear the timer on both settle paths, and let the existing
rollback-plus-message path handle the rejection. Do not add a separate timeout branch.

## Example

```typescript
// src/store/completionWriteQueue.ts (entire module)
const queues = new Map<string, Promise<void>>();

export function enqueueCompletionWrite(
  key: string,
  write: () => Promise<void>,
): Promise<void> {
  const previous = queues.get(key) ?? Promise.resolve();
  const queued = previous.catch(() => {}).then(write);
  queues.set(key, queued);
  return queued.finally(() => {
    if (queues.get(key) === queued) queues.delete(key);
  });
}

// src/store/writeTimeout.ts
/**
 * Deadline for a durable backend write.
 *
 * Firestore's JS SDK runs on an in-memory cache under React Native (no
 * `persistentLocalCache` is configured in src/firebase/config.ts), so a write
 * issued while offline never settles: it stays pending until connectivity
 * returns and is lost outright if the app is killed first. Without a deadline
 * the store's `await` hangs forever, which strands the ritual editor sheet with
 * its Cancel button disabled.
 *
 * Racing every write against a deadline turns that hang into the ordinary
 * failure the store already handles — optimistic rollback plus a "couldn't
 * save" message — so the user keeps a usable app and an honest answer.
 */
export const WRITE_TIMEOUT_MS = 10_000;

export class WriteTimeoutError extends Error {
  constructor() {
    super('Backend write timed out');
    this.name = 'WriteTimeoutError';
  }
}

/** Reject with WriteTimeoutError if `operation` has not settled by the deadline. */
export function withWriteTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number = WRITE_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new WriteTimeoutError()), timeoutMs);
    const settle = <A>(handler: (value: A) => void) => (value: A) => {
      clearTimeout(timer);
      handler(value);
    };
    operation.then(settle(resolve), settle(reject));
  });
}

// src/store/ritualStore.ts — completion writes keyed by uid + day + window
      await enqueueWrite(`${uid}_${today}_${timeKey}`, () =>
        withWriteTimeout(writeCompletion(uid, today, timeKey, completedIds)));

// order writes keyed by uid + window; the task re-reads state at execution time
    await enqueueWrite(`${uid}_ritual-order_${timeSegment}`, async () => {
      const rituals = get().rituals;
      const reordered = moveRitualToEnd(rituals[timeSegment], id);
      if (reordered === rituals[timeSegment]) return;
      set({ rituals: { ...rituals, [timeSegment]: reordered } });
      try {
        await withWriteTimeout(writeRitualOrder(reordered, timeSegment, uid));
      } catch (e) {
        console.error('Postpone failed:', e);
        set((state) => rollbackFailedOrder(state, timeSegment, rituals[timeSegment]));
        saved = false;
      }
    });
```

## Files Using This Pattern

- `src/store/completionWriteQueue.ts` — the whole queue; thirteen lines and no other dependency.
- `src/store/completionWriteQueue.test.ts` — proves same-key ordering, cross-key concurrency, and
  that a rejection does not cancel the task behind it.
- `src/store/writeTimeout.ts` — the deadline constant, the distinct error type, and the race.
- `src/store/writeTimeout.test.ts` — covers both settle paths and timer cleanup.
- `src/store/ritualStore.ts` — enqueues completion writes and order writes under different keys;
  wraps every durable call in `withWriteTimeout`.
- `src/store/packOperations.ts` — deadlines each pack write for the same reason.
- `src/firebase/writes.ts` — the underlying writes; deliberately unaware of both the queue and the
  deadline, so the policy stays in one layer.

## Related

- [Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](../../decisions/005-serialized-writes-and-deadlines.md)
- [Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](../../decisions/004-optimistic-store-state-and-derived-reads.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Recoverable startup and honest save failures](../../intent/feature-trustworthy-sync-and-startup.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
