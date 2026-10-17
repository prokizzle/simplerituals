import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { loadCompletions, loadRituals, applyCompletionChange, reportHandledError, switchToPackOp, writeRitual } = vi.hoisted(() => ({
  loadCompletions: vi.fn(),
  loadRituals: vi.fn(),
  applyCompletionChange: vi.fn(),
  reportHandledError: vi.fn(),
  switchToPackOp: vi.fn(),
  writeRitual: vi.fn(),
}));
vi.mock('../backend/auth', () => ({ ensureAuth: vi.fn() }));
vi.mock('../backend/reads', () => ({ loadCompletions, loadRituals }));
vi.mock('../backend/writes', () => ({
  writeCompletion: vi.fn(),
  applyCompletionChange,
  writeRitual,
  writeRitualOrder: vi.fn(),
  writeRitualPositions: vi.fn(async () => {}),
  deleteRitual: vi.fn(),
}));
vi.mock('../backend/switchPack', () => ({ switchToPack: switchToPackOp }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError }));

import { PACKS } from '../data/packs';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { refreshAfterRollover } from './foregroundRefresh';
import { useRitualStore } from './ritualStore';
import { WRITE_TIMEOUT_MS } from './writeTimeout';

const emptyRituals = (): Record<TimeOfDay, Ritual[]> => ({ morning: [], afternoon: [], evening: [] });
const emptyToday = () => ({ morning: [], afternoon: [], evening: [] });

const ritual = (id: string): Ritual => ({ id, n: id, sub: '', t: '07:00', tier: 'must', done: false });
const withMorning = (...ids: string[]): Record<TimeOfDay, Ritual[]> => ({
  ...emptyRituals(),
  morning: ids.map(ritual),
});

const TODAY = '2026-09-22';

function resetStore(overrides: Partial<ReturnType<typeof useRitualStore.getState>> = {}) {
  useRitualStore.setState({
    uid: 'u1',
    isAuthenticated: true,
    isLoading: false,
    isSwitching: false,
    rituals: emptyRituals(),
    completions: {},
    todayCompleted: emptyToday(),
    completionsDay: null,
    completionOps: [],
    activePackId: 'slow',
    error: null,
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 22, 9));
  loadCompletions.mockResolvedValue({ byDate: {}, today: emptyToday() });
  loadRituals.mockResolvedValue({ rituals: emptyRituals(), activePackId: 'slow' });
  writeRitual.mockResolvedValue(undefined);
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

// ================================================================
// refreshAfterRollover — finding: a failed reload must stay retryable
// ================================================================
describe('refreshAfterRollover', () => {
  it('does nothing when the overlay already describes today', async () => {
    resetStore({ completionsDay: TODAY });
    await refreshAfterRollover();
    expect(loadCompletions).not.toHaveBeenCalled();
    expect(loadRituals).not.toHaveBeenCalled();
  });

  it('clears the stale overlay and reloads both halves', async () => {
    resetStore({ completionsDay: '2026-09-21' });
    await refreshAfterRollover();
    expect(loadCompletions).toHaveBeenCalledOnce();
    expect(loadRituals).toHaveBeenCalledOnce();
    expect(useRitualStore.getState().completionsDay).toBe(TODAY);
  });

  it('does not report an offline reload, and still retries it on the next foreground', async () => {
    resetStore({ completionsDay: '2026-09-21' });
    loadCompletions.mockRejectedValueOnce({ code: 'unavailable', message: 'Failed to get documents from server. (However, these documents may exist in the local cache.)' });

    await refreshAfterRollover();
    expect(useRitualStore.getState().completionsDay).toBe('2026-09-21');
    expect(reportHandledError).not.toHaveBeenCalled();
  });

  it('reads the new day from the server, so an offline cache cannot pose as it (SIM-238 review B)', async () => {
    resetStore({ completionsDay: '2026-09-21' });
    await refreshAfterRollover();
    expect(loadCompletions).toHaveBeenCalledWith('u1', { fromServer: true });
  });

  it('restores the stale day stamp when the reload fails, so the next foreground retries', async () => {
    resetStore({ completionsDay: '2026-09-21' });
    loadCompletions.mockRejectedValueOnce(new Error('Firestore offline'));

    await refreshAfterRollover();
    expect(useRitualStore.getState().completionsDay).toBe('2026-09-21');
    expect(reportHandledError).toHaveBeenCalledOnce();
    expect(loadRituals).not.toHaveBeenCalled();

    // The retry is the point: with the new day stamped in, rolloverIfNewDay
    // would return false forever and the unverified empty overlay would stand.
    await refreshAfterRollover();
    expect(loadCompletions).toHaveBeenCalledTimes(2);
    expect(useRitualStore.getState().completionsDay).toBe(TODAY);
  });

  it('keeps a tick made during a failing reload, so the next toggle does not wipe it', async () => {
    const stale = { ...withMorning('a', 'b'), morning: withMorning('a', 'b').morning.map((r) => ({ ...r, done: true })) };
    resetStore({ completionsDay: '2026-09-21', timeSegment: 'morning', rituals: stale, todayCompleted: { ...emptyToday(), morning: ['a', 'b'] } });
    let fail!: (error: Error) => void;
    loadCompletions.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    // Offline: every completion transaction fails, so nothing is confirmed.
    applyCompletionChange.mockRejectedValue(new Error('offline'));

    const refreshing = refreshAfterRollover();
    expect(useRitualStore.getState().rituals.morning.every((r) => !r.done)).toBe(true);
    useRitualStore.getState().toggleRitual('a');
    await vi.runAllTimersAsync();
    fail(new Error('Firestore offline'));
    await refreshing;

    // The person acted on the new day, so today's stamp stands.
    expect(useRitualStore.getState().completionsDay).toBe(TODAY);
    applyCompletionChange.mockClear();
    useRitualStore.getState().toggleRitual('b');
    await vi.runAllTimersAsync();

    const morning = useRitualStore.getState().rituals.morning;
    expect(morning.filter((r) => r.done).map((r) => r.id)).toEqual(['a', 'b']);
    // B is sent, and A, which failed offline, is sent again with it, both on today.
    expect(applyCompletionChange).toHaveBeenCalledWith({ uid: 'u1', dayId: TODAY, window: 'morning', ritualId: 'b', kind: 'add' });
    expect(applyCompletionChange).toHaveBeenCalledWith({ uid: 'u1', dayId: TODAY, window: 'morning', ritualId: 'a', kind: 'add' });
  });

  it('still restores the stale stamp when nothing changed during the failed reload', async () => {
    resetStore({ completionsDay: '2026-09-21', rituals: withMorning('a') });
    let fail!: (error: Error) => void;
    loadCompletions.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));

    const refreshing = refreshAfterRollover();
    useRitualStore.getState().setTimeSegment('evening');
    fail(new Error('Firestore offline'));
    await refreshing;

    expect(useRitualStore.getState().completionsDay).toBe('2026-09-21');
  });
});

// ================================================================
// Reads during an account switch — finding: guard the captured uid
// ================================================================
describe('reads issued for an account that is no longer signed in', () => {
  it('drops a loadRituals result that lands after the store was rebound', async () => {
    let finish!: (value: { rituals: Record<TimeOfDay, Ritual[]>; activePackId: string }) => void;
    loadRituals.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));

    const reading = useRitualStore.getState().loadRituals();
    // The destination account takes over mid-read.
    useRitualStore.setState({ uid: 'u2', rituals: withMorning('destination'), isLoading: false });
    finish({ rituals: withMorning('source'), activePackId: 'slow' });
    await reading;

    expect(useRitualStore.getState().rituals.morning.map((r) => r.id)).toEqual(['destination']);
    expect(useRitualStore.getState().isLoading).toBe(false);
  });

  it('drops a loadRituals failure that lands after the store was rebound', async () => {
    let fail!: (error: Error) => void;
    loadRituals.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));

    const reading = useRitualStore.getState().loadRituals();
    useRitualStore.setState({ uid: 'u2', isLoading: false });
    fail(new Error('source offline'));
    await reading;

    expect(useRitualStore.getState().error).toBeNull();
  });

  it('drops a loadCompletions result that lands after the store was rebound', async () => {
    let finish!: (value: { byDate: Record<string, never>; today: Record<TimeOfDay, string[]> }) => void;
    loadCompletions.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));

    const reading = useRitualStore.getState().loadCompletions();
    useRitualStore.setState({ uid: 'u2' });
    finish({ byDate: {}, today: { ...emptyToday(), morning: ['source'] } });
    await reading;

    expect(useRitualStore.getState().todayCompleted.morning).toEqual([]);
    expect(useRitualStore.getState().completionsDay).toBeNull();
  });

  it('swallows a loadCompletions failure that belongs to the previous account', async () => {
    let fail!: (error: Error) => void;
    loadCompletions.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));

    const reading = useRitualStore.getState().loadCompletions();
    useRitualStore.setState({ uid: 'u2' });
    fail(new Error('source offline'));

    await expect(reading).resolves.toBeUndefined();
  });

  it('still surfaces a failure for the account that is still signed in', async () => {
    loadCompletions.mockRejectedValueOnce(new Error('offline'));
    await expect(useRitualStore.getState().loadCompletions()).rejects.toThrow('offline');
  });
});

// ================================================================
// switchToPack — findings: report the outcome, read state after settling
// ================================================================
describe('switchToPack', () => {
  const pack = PACKS[0];

  it('reports success only when the switch landed', async () => {
    switchToPackOp.mockResolvedValueOnce({ rituals: withMorning('new'), activePackId: pack.id });
    await expect(useRitualStore.getState().switchToPack(pack)).resolves.toBe(true);
    expect(useRitualStore.getState().activePackId).toBe(pack.id);
    expect(useRitualStore.getState().isSwitching).toBe(false);
  });

  it('reports failure without signing off on the pack', async () => {
    switchToPackOp.mockRejectedValueOnce(new Error('permission-denied'));
    await expect(useRitualStore.getState().switchToPack(pack)).resolves.toBe(false);
    expect(reportHandledError).toHaveBeenCalledOnce();
  });

  it('reports failure with no uid and with a switch already running', async () => {
    resetStore({ uid: null });
    await expect(useRitualStore.getState().switchToPack(pack)).resolves.toBe(false);
    resetStore({ isSwitching: true });
    await expect(useRitualStore.getState().switchToPack(pack)).resolves.toBe(false);
    expect(switchToPackOp).not.toHaveBeenCalled();
  });

  it('reads the ritual list after the previous switch settles, not before', async () => {
    resetStore({ rituals: withMorning('original') });
    let commitFirst!: (value: { rituals: Record<TimeOfDay, Ritual[]>; activePackId: string }) => void;
    switchToPackOp.mockReturnValueOnce(new Promise((resolve) => { commitFirst = resolve; }));

    const first = useRitualStore.getState().switchToPack(pack);
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await first).toBe(false);
    // The deadline released the UI, but the first switch is still running.
    expect(useRitualStore.getState().isSwitching).toBe(false);

    switchToPackOp.mockResolvedValueOnce({ rituals: withMorning('second'), activePackId: PACKS[1].id });
    const second = useRitualStore.getState().switchToPack(PACKS[1]);

    // The first attempt commits late; its rituals are now the ones on screen.
    commitFirst({ rituals: withMorning('first'), activePackId: pack.id });
    await vi.advanceTimersByTimeAsync(0);
    expect(await second).toBe(true);

    // Capturing `rituals` at call time would have handed the second switch
    // ['original'], leaving the first pack's documents behind undeleted.
    expect(switchToPackOp.mock.calls[1][2].morning.map((r: Ritual) => r.id)).toEqual(['first']);
  });
});

// ================================================================
// updateRitual — finding: a write that lands after its deadline must not
// write back the snapshot taken before the user's later edits
// ================================================================
describe('updateRitual after its deadline', () => {
  it('folds the landed update into current state instead of the stale snapshot', async () => {
    resetStore({ rituals: withMorning('edited') });
    let commitWrite!: () => void;
    writeRitual.mockReturnValueOnce(new Promise<void>((resolve) => { commitWrite = resolve; }));

    const update = useRitualStore.getState().updateRitual('edited', { n: 'renamed' });
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await update).toBe(false);

    // The user keeps working while the first write is still in flight.
    await useRitualStore.getState().addRitual({ n: 'later', sub: '', t: '08:00', tier: 'must', done: false }, 'morning');

    commitWrite();
    await vi.advanceTimersByTimeAsync(0);

    const morning = useRitualStore.getState().rituals.morning;
    // Writing `update.nextRituals` back here would have dropped 'later'.
    expect(morning.map((r) => r.n)).toEqual(['renamed', 'later']);
  });

  it('leaves a ritual the user moved to another window where they put it', async () => {
    resetStore({ rituals: withMorning('moved') });
    let commitWrite!: () => void;
    writeRitual.mockReturnValueOnce(new Promise<void>((resolve) => { commitWrite = resolve; }));

    const update = useRitualStore.getState().updateRitual('moved', { n: 'renamed' });
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await update).toBe(false);

    // The user moves the rolled-back ritual to the evening; that move issues its
    // own durable write, later than the one still in flight.
    useRitualStore.setState({
      rituals: { ...emptyRituals(), evening: [ritual('moved')] },
    });

    commitWrite();
    await vi.advanceTimersByTimeAsync(0);

    const state = useRitualStore.getState().rituals;
    expect(state.morning).toEqual([]);
    expect(state.evening.map((r) => r.id)).toEqual(['moved']);
  });

  it('does not resurrect a ritual the user deleted while the write was in flight', async () => {
    resetStore({ rituals: withMorning('doomed') });
    let commitWrite!: () => void;
    writeRitual.mockReturnValueOnce(new Promise<void>((resolve) => { commitWrite = resolve; }));

    const update = useRitualStore.getState().updateRitual('doomed', { n: 'renamed' });
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    expect(await update).toBe(false);

    useRitualStore.setState({ rituals: emptyRituals() });
    commitWrite();
    await vi.advanceTimersByTimeAsync(0);

    expect(useRitualStore.getState().rituals.morning).toEqual([]);
  });
});
