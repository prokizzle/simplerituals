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

/**
 * Deadline for account deletion.
 *
 * Longer than a single write because deletion is not one: it reads every
 * document in each subcollection and then issues a delete per document, so a
 * user with months of completions legitimately needs more wall clock than
 * someone saving one ritual. The point is not to be tight — it is that the
 * operation ends. Without any deadline a stalled network leaves the Settings
 * row reading "Deleting account…" with its handler removed, no error, and no
 * retry short of relaunching.
 */
export const DELETE_TIMEOUT_MS = 60_000;

export class WriteTimeoutError extends Error {
  /**
   * The underlying operation. A timeout does not cancel it: Firestore can
   * still commit after this rejection. Callers must not roll back or start a
   * competing write until `settled` finishes. A later rejection is the
   * failure; a later resolution means the optimistic state was right.
   */
  readonly settled: Promise<unknown>;

  constructor(settled: Promise<unknown>) {
    super('Backend write timed out');
    this.name = 'WriteTimeoutError';
    this.settled = settled;
    void settled.catch(() => {});
  }
}

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Deadline for every attempt. A retry of the same key waits for the original
 * operation instead of issuing a second write that can race it — but it waits
 * behind its own deadline. Handing back the raw in-flight promise would let a
 * retry inherit an already-expired attempt and hang forever, which is the hang
 * the deadline exists to prevent.
 */
export function withSingleFlightTimeout<T>(
  key: string,
  start: () => Promise<T>,
  timeoutMs: number = WRITE_TIMEOUT_MS,
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return withWriteTimeout(existing as Promise<T>, timeoutMs);
  const real = start().finally(() => {
    if (inFlight.get(key) === real) inFlight.delete(key);
  });
  inFlight.set(key, real);
  return withWriteTimeout(real, timeoutMs);
}

/** Reject with WriteTimeoutError if `operation` has not settled by the deadline. */
export function withWriteTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number = WRITE_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new WriteTimeoutError(operation));
    }, timeoutMs);
    operation.then(
      (value) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** True when the deadline fired and the write is still in flight. */
export function keepOptimisticOnTimeout(error: unknown, onLateFailure: (error: unknown) => void): boolean {
  if (!(error instanceof WriteTimeoutError)) return false;
  void error.settled.then(() => undefined, onLateFailure);
  return true;
}
