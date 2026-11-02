const queues = new Map<string, Promise<void>>();

// Set for the whole drain-and-reload window. A completion accepted after this
// would be killed by reloadAsync and lost; rejecting it lets the caller show
// the retry banner instead of pretending the tick was saved.
let writesClosed = false;

export function enqueueCompletionWrite(
  key: string,
  write: () => Promise<void>,
): Promise<void> {
  if (writesClosed) {
    return Promise.reject(new Error('Completion writes are closed for reload'));
  }
  const previous = queues.get(key);
  // No predecessor: start now, so a caller that races the write sees it begin
  // before the first await. A predecessor still has to finish, including one
  // whose caller already hit the deadline.
  const queued = previous ? previous.catch(() => {}).then(write) : write();
  queues.set(key, queued);
  return queued.finally(() => {
    if (queues.get(key) === queued) queues.delete(key);
  });
}

/** True while a write for `key` is queued or in flight. */
export function hasPendingWrite(key: string): boolean {
  return queues.has(key);
}

/**
 * True while any write is queued or in flight (goodparts-mal). A write whose caller hit its
 * deadline stays here until it settles, and its late-commit callback still updates the store,
 * so sign-out waits for this to be false before resetting the store under a new account.
 */
export function hasAnyPendingWrite(): boolean {
  return queues.size > 0;
}

/**
 * Wait for every in-flight write to settle.
 *
 * Used before an OTA reload: `Updates.reloadAsync()` tears down the JS runtime,
 * and a completion write still in flight would be lost silently — the person
 * ticked something off and it would be gone on relaunch.
 *
 * Each map entry is the *tail* of its key's chain, so awaiting it awaits every
 * write queued behind it. Settled, not resolved: a failed write must not block
 * the reload, and it has already been reported and rolled back at its call site.
 */
export async function drainCompletionWrites(): Promise<void> {
  writesClosed = true;
  await Promise.allSettled([...queues.values()]);
}

/** Reload failed, so the runtime is still alive and taps must save again. */
export function reopenCompletionWrites(): void {
  writesClosed = false;
}
