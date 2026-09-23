import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WRITE_TIMEOUT_MS, WriteTimeoutError, withSingleFlightTimeout, withWriteTimeout } from './writeTimeout';

describe('withWriteTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the operation value when it settles in time', async () => {
    const promise = withWriteTimeout(Promise.resolve('written'));
    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe('written');
  });

  it('propagates the original rejection rather than a timeout', async () => {
    // Reject asynchronously so the rejection is never momentarily unhandled.
    const failing = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('permission-denied')), 1);
    });
    const promise = withWriteTimeout(failing);
    const assertion = expect(promise).rejects.toThrow('permission-denied');
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
  });

  it('rejects with WriteTimeoutError when the operation never settles', async () => {
    // A Firestore write issued while offline never settles on RN's memory cache.
    const promise = withWriteTimeout(new Promise(() => {}));
    const assertion = expect(promise).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await assertion;
  });

  it('keeps the underlying write alive after the deadline', async () => {
    let resolveWrite!: (value: string) => void;
    const write = new Promise<string>((resolve) => { resolveWrite = resolve; });
    const promise = withWriteTimeout(write);
    const timedOut = expect(promise).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    const error = await promise.catch((caught: unknown) => caught);
    await timedOut;
    expect(error).toBeInstanceOf(WriteTimeoutError);
    const settled = (error as WriteTimeoutError).settled;
    resolveWrite('committed');
    await expect(settled).resolves.toBe('committed');
  });

  it('does not time out a slow write that settles just before the deadline', async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve('ok'), WRITE_TIMEOUT_MS - 1));
    const promise = withWriteTimeout(slow);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await expect(promise).resolves.toBe('ok');
  });

  it('does not start a second write while the first attempt is still in flight', async () => {
    const start = vi.fn(() => new Promise<string>(() => {}));
    const first = withSingleFlightTimeout('ritual-1', start);
    const second = withSingleFlightTimeout('ritual-1', start);
    const firstTimedOut = expect(first).rejects.toBeInstanceOf(WriteTimeoutError);
    const secondTimedOut = expect(second).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await firstTimedOut;
    await secondTimedOut;
    expect(start).toHaveBeenCalledOnce();
  });

  // The retry joins the in-flight write rather than racing it, but it gets its
  // own deadline. Handing back the raw in-flight promise made a retry after the
  // first timeout wait forever — the exact hang the deadline exists to end.
  it('gives a retry after the first timeout its own deadline', async () => {
    const start = vi.fn(() => new Promise<string>(() => {}));
    const first = withSingleFlightTimeout('ritual-2', start);
    const firstTimedOut = expect(first).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await firstTimedOut;

    const retry = withSingleFlightTimeout('ritual-2', start);
    const retryTimedOut = expect(retry).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await retryTimedOut;
    expect(start).toHaveBeenCalledOnce();
  });

  it('resolves a retry when the joined write commits before the retry deadline', async () => {
    let commit!: (value: string) => void;
    const start = vi.fn(() => new Promise<string>((resolve) => { commit = resolve; }));
    const first = withSingleFlightTimeout('ritual-3', start);
    const firstTimedOut = expect(first).rejects.toBeInstanceOf(WriteTimeoutError);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await firstTimedOut;

    const retry = withSingleFlightTimeout('ritual-3', start);
    commit('committed');
    await expect(retry).resolves.toBe('committed');
    expect(start).toHaveBeenCalledOnce();
  });

  it('clears its timer so a resolved write leaves nothing pending', async () => {
    const promise = withWriteTimeout(Promise.resolve('written'));
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(vi.getTimerCount()).toBe(0);
  });
});
