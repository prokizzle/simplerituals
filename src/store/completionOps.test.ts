import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { applyCompletionChange, reportHandledError } = vi.hoisted(() => ({
  applyCompletionChange: vi.fn(),
  reportHandledError: vi.fn(),
}));
vi.mock('../backend/writes', () => ({ applyCompletionChange }));
vi.mock('./journalRefresh', () => ({ refreshSourceJournal: vi.fn(async () => {}) }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError }));

import type { TimeOfDay } from '../data/rituals';
import { overlayChanges, pruneChanges, recordCompletionChange, retryCompletionChanges } from './completionOps';
import type { QueuedChange, RitualState } from './ritualStore.types';
import { WRITE_TIMEOUT_MS } from './writeTimeout';

const DAY = '2026-10-16';
const none = (): Record<TimeOfDay, string[]> => ({ morning: [], afternoon: [], evening: [] });

/** A minimal store: just the fields the tap queue reads and writes. */
function store() {
  let state = {
    uid: 'u1',
    rituals: { morning: [], afternoon: [], evening: [] },
    todayCompleted: none(),
    completions: {},
    completionOps: [] as QueuedChange[],
    completionSyncError: null as TimeOfDay | null,
    rolloverIfNewDay: () => false,
  } as unknown as RitualState;
  const get = () => state;
  const set = (partial: Partial<RitualState> | ((s: RitualState) => Partial<RitualState>)) => {
    state = { ...state, ...(typeof partial === 'function' ? partial(state) : partial) };
  };
  return { get, set };
}

const op = (fields: Partial<QueuedChange>): QueuedChange => ({
  uid: 'u1', dayId: DAY, window: 'morning', ritualId: 'a', kind: 'add', seq: 1, status: 'done', settledAt: 1, ...fields,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 16, 9));
});
afterEach(() => vi.useRealTimers());

describe('recordCompletionChange', () => {
  it('a write past its deadline shows the retry state, and is confirmed if it lands late', async () => {
    const { get, set } = store();
    let land!: () => void;
    applyCompletionChange.mockReturnValueOnce(new Promise<void>((resolve) => { land = resolve; }));

    const saved = recordCompletionChange('morning', 'a', 'add', get, set);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);

    expect(await saved).toBe(false);
    expect(get().completionSyncError).toBe('morning');
    land();
    await vi.waitFor(() => expect(get().completionOps[0].status).toBe('done'));
    expect(get().completionSyncError).toBeNull();
  });

  it('a timed-out tap is not sent again while its first write may still land, and its late commit ends it', async () => {
    const { get, set } = store();
    let land!: () => void;
    applyCompletionChange.mockReturnValueOnce(new Promise<void>((resolve) => { land = resolve; }));
    applyCompletionChange.mockResolvedValue(undefined);

    const saved = recordCompletionChange('morning', 'a', 'add', get, set);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await saved).toBe(false);
    expect(get().completionSyncError).toBe('morning');

    // The Retry button, a foreground and the next tap all retry, while a's first write is held.
    const retried = retryCompletionChanges(get, set);
    const next = recordCompletionChange('morning', 'b', 'add', get, set);
    land();
    await retried;
    await next;
    await vi.waitFor(() => expect(get().completionOps.find((op) => op.ritualId === 'a')?.status).toBe('done'));
    await retryCompletionChanges(get, set);

    const sendsOfA = applyCompletionChange.mock.calls.filter(([change]) => change.ritualId === 'a');
    expect(sendsOfA).toHaveLength(1);
    expect(get().completionSyncError).toBeNull();
  });

  it('reports a write that fails after its deadline, and keeps the tap to retry', async () => {
    const { get, set } = store();
    let fail!: (error: Error) => void;
    applyCompletionChange.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));

    const saved = recordCompletionChange('morning', 'a', 'add', get, set);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await saved).toBe(false);
    fail(new Error('offline'));

    await vi.waitFor(() => expect(reportHandledError).toHaveBeenCalledWith('Sync completion failed', expect.any(Error), { timeKey: 'morning' }));
    expect(get().completionOps[0].status).toBe('failed');
  });

  it('a newer tap on the same ritual replaces a failed one, so only the latest intent is retried', async () => {
    const { get, set } = store();
    applyCompletionChange.mockRejectedValueOnce(new Error('offline'));
    await recordCompletionChange('morning', 'a', 'add', get, set);
    applyCompletionChange.mockResolvedValue(undefined);

    await recordCompletionChange('morning', 'a', 'remove', get, set);

    expect(get().completionOps.map((queued) => queued.kind)).toEqual(['remove']);
    expect(applyCompletionChange).toHaveBeenLastCalledWith({ uid: 'u1', dayId: DAY, window: 'morning', ritualId: 'a', kind: 'remove' });
    expect(get().todayCompleted.morning).toEqual([]);
  });

  it('records the tap locally but sends nothing without an account', async () => {
    const { get, set } = store();
    set({ uid: null });

    expect(await recordCompletionChange('morning', 'a', 'add', get, set)).toBe(false);
    expect(get().todayCompleted.morning).toEqual(['a']);
    expect(applyCompletionChange).not.toHaveBeenCalled();
  });

  it('drops a tap that fails after a newer tap on the same ritual was made', async () => {
    const { get, set } = store();
    let fail!: (error: Error) => void;
    applyCompletionChange.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const first = recordCompletionChange('morning', 'a', 'add', get, set);
    applyCompletionChange.mockResolvedValue(undefined);
    const second = recordCompletionChange('morning', 'a', 'remove', get, set);

    fail(new Error('offline'));
    await first;
    await second;

    expect(get().completionOps.map((queued) => [queued.kind, queued.status])).toEqual([['remove', 'done']]);
    expect(get().completionSyncError).toBeNull();
  });
});

describe('retryCompletionChanges', () => {
  it('sends nothing when no tap failed', async () => {
    const { get, set } = store();
    await retryCompletionChanges(get, set);
    expect(applyCompletionChange).not.toHaveBeenCalled();
  });
});

describe('overlayChanges and pruneChanges', () => {
  it('lays over only taps the read could not have seen, for this account and day', () => {
    const ops = [
      op({ seq: 1, ritualId: 'seen', status: 'done', settledAt: 5 }),
      op({ seq: 2, ritualId: 'late', status: 'done', settledAt: 9 }),
      op({ seq: 3, ritualId: 'open', status: 'sending', settledAt: 0 }),
      op({ seq: 4, ritualId: 'x', kind: 'remove', status: 'failed', settledAt: 7 }),
      op({ seq: 5, ritualId: 'other-day', dayId: '2026-10-15', status: 'failed' }),
      op({ seq: 6, ritualId: 'other-user', uid: 'u2', status: 'failed' }),
    ];

    const shown = overlayChanges({ ...none(), morning: ['x'] }, ops, 'u1', DAY, 6);

    expect(shown.morning).toEqual(['late', 'open']);
    expect(pruneChanges(ops, 'u1', 6).map((queued) => queued.seq)).toEqual([2, 3, 4, 5]);
  });
});
