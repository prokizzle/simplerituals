import { describe, expect, it, vi } from 'vitest';
import { drainCompletionWrites, enqueueCompletionWrite, hasAnyPendingWrite, hasPendingWrite, reopenCompletionWrites } from './completionWriteQueue';

describe('completion write queue', () => {
  it('serializes writes for the same day/window in tap order', async () => {
    let finishFirst!: () => void;
    const calls: string[] = [];
    const first = enqueueCompletionWrite('u_2026-07-24_morning', async () => {
      calls.push('first:start');
      await new Promise<void>((resolve) => { finishFirst = resolve; });
      calls.push('first:end');
    });
    const secondTask = vi.fn(async () => { calls.push('second'); });
    const second = enqueueCompletionWrite('u_2026-07-24_morning', secondTask);

    await vi.waitFor(() => expect(calls).toEqual(['first:start']));
    expect(secondTask).not.toHaveBeenCalled();
    finishFirst();
    await Promise.all([first, second]);
    expect(calls).toEqual(['first:start', 'first:end', 'second']);
  });

  it('continues with the latest queued state after an earlier failure', async () => {
    const second = vi.fn().mockResolvedValue(undefined);
    await expect(Promise.all([
      enqueueCompletionWrite('key', () => Promise.reject(new Error('offline'))),
      enqueueCompletionWrite('key', second),
    ])).rejects.toThrow('offline');
    await vi.waitFor(() => expect(second).toHaveBeenCalledOnce());
  });

  it('closes new writes for a reload and waits for the ones already queued', async () => {
    let release!: () => void;
    const queued = enqueueCompletionWrite('pending', () => new Promise<void>((resolve) => {
      release = resolve;
    }));
    const draining = drainCompletionWrites();
    await expect(enqueueCompletionWrite('late', async () => {})).rejects.toThrow(/closed for reload/);
    release();
    await queued;
    await draining;
    reopenCompletionWrites();
    await expect(enqueueCompletionWrite('after', async () => {})).resolves.toBeUndefined();
  });
});

describe('hasPendingWrite', () => {
  it('is true only while a write for the key is queued or in flight', async () => {
    let finish!: () => void;
    const write = enqueueCompletionWrite('pending-key', () => new Promise<void>((resolve) => { finish = resolve; }));
    expect(hasPendingWrite('pending-key')).toBe(true);
    expect(hasPendingWrite('other-key')).toBe(false);
    finish();
    await write;
    expect(hasPendingWrite('pending-key')).toBe(false);
  });
});

describe('hasAnyPendingWrite (goodparts-mal)', () => {
  it('is true while any write is in flight, including one its caller gave up on', async () => {
    let finish!: () => void;
    const write = enqueueCompletionWrite('any-pending', () => new Promise<void>((r) => { finish = r; }));
    expect(hasAnyPendingWrite()).toBe(true);
    finish();
    await write;
    expect(hasAnyPendingWrite()).toBe(false);
  });
});
