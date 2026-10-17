import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompletionChange } from '../data/completionOp';
import type { Ritual, TimeOfDay } from '../data/rituals';

// A fake server: each day's completed ids per window, changed one tap at a time.
const h = vi.hoisted(() => ({
  days: {} as Record<string, Record<'morning' | 'afternoon' | 'evening', string[]>>,
  gate: null as Promise<void> | null,
  fail: false,
}));
const { loadCompletions, loadRituals, applyCompletionChange, reportHandledError } = vi.hoisted(() => ({
  loadCompletions: vi.fn(),
  loadRituals: vi.fn(),
  applyCompletionChange: vi.fn(),
  reportHandledError: vi.fn(),
}));
vi.mock('../backend/auth', () => ({ ensureAuth: vi.fn() }));
vi.mock('../backend/reads', () => ({ loadCompletions, loadRituals }));
vi.mock('../backend/writes', () => ({
  applyCompletionChange,
  writeCompletion: vi.fn(),
  writeRitual: vi.fn(),
  writeRitualOrder: vi.fn(),
  writeRitualPositions: vi.fn(async () => {}),
  deleteRitual: vi.fn(),
}));
vi.mock('../backend/switchPack', () => ({ switchToPack: vi.fn() }));
vi.mock('./journalRefresh', () => ({ refreshSourceJournal: vi.fn(async () => {}) }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError }));
vi.mock('../review/reviewPrompt', () => ({ maybeRequestReview: vi.fn(async () => {}) }));

import { writeRitual } from '../backend/writes';
import { applyChange } from '../data/completionOp';
import { getTodayId } from '../utils/ritualUtils';
import { hasPendingWrite } from './completionWriteQueue';
import { refreshOnForeground } from './foregroundRefresh';
import { useRitualStore } from './ritualStore';

const ritual = (id: string, done = false): Ritual => ({ id, n: id, sub: '', t: '', tier: 'must', done });
const none = () => ({ morning: [] as string[], afternoon: [] as string[], evening: [] as string[] });
const server = (day = getTodayId()) => {
  h.days[day] ??= none();
  return h.days[day];
};
const snapshot = () => ({
  byDate: Object.values(server()).some((ids) => ids.length) ? { [getTodayId()]: 'kept' } : {},
  today: { morning: [...server().morning], afternoon: [...server().afternoon], evening: [...server().evening] },
});
const doneIds = (window: TimeOfDay) => (
  useRitualStore.getState().rituals[window].filter((r) => r.done).map((r) => r.id)
);
const settled = (window: TimeOfDay = 'morning', day = getTodayId()) => (
  vi.waitFor(() => expect(hasPendingWrite(`u1_${day}_${window}`)).toBe(false))
);

/** The store as it was after the last load: the server held `saved` for each window today. */
function seedSameDay(rituals: Partial<Record<TimeOfDay, Ritual[]>>, saved = none()) {
  h.days = { [getTodayId()]: { ...saved } };
  useRitualStore.setState({
    uid: 'u1',
    timeSegment: 'morning',
    completionsDay: getTodayId(),
    todayCompleted: { ...saved },
    completionOps: [],
    completions: {},
    completionSyncError: null,
    isSwitching: false,
    rituals: { morning: [], afternoon: [], evening: [], ...rituals },
  });
}

/** A held server read: `release` answers with what the server held when the read was issued. */
function holdRead() {
  const stale = snapshot();
  let resolveRead!: (value: unknown) => void;
  loadCompletions.mockReturnValueOnce(new Promise((resolve) => { resolveRead = resolve; }));
  return { release: () => resolveRead(stale) };
}

function holdWrites() {
  let open!: () => void;
  h.gate = new Promise<void>((resolve) => { open = resolve; });
  return () => { h.gate = null; open(); };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 16, 9));
  h.gate = null;
  h.fail = false;
  loadCompletions.mockImplementation(async () => snapshot());
  applyCompletionChange.mockImplementation(async (change: CompletionChange) => {
    if (h.gate) await h.gate;
    if (h.fail) throw new Error('offline');
    const day = server(change.dayId);
    day[change.window] = applyChange(day[change.window], change);
  });
});
afterEach(() => vi.useRealTimers());

describe('same-day foreground refresh (SIM-238)', () => {
  it('picks up a completion made on another device, so it is no longer next', async () => {
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    server().morning = ['a'];

    await refreshOnForeground();

    expect(doneIds('morning')).toEqual(['a']);
    expect(useRitualStore.getState().completions[getTodayId()]).toBe('kept');
    expect(loadRituals).not.toHaveBeenCalled();
  });

  it('a tap made before the read returns keeps the other device\'s completion (review #2)', async () => {
    seedSameDay({ morning: [ritual('x'), ritual('b')] });
    server().morning = ['x']; // device B completed x
    const read = holdRead();

    const refresh = refreshOnForeground();
    useRitualStore.getState().toggleRitual('b');
    await settled();
    read.release();
    await refresh;

    expect(server().morning).toEqual(['x', 'b']);
    expect(doneIds('morning')).toEqual(['x', 'b']);
  });

  it('a tap writes only itself, so a remote completion survives with no refresh at all', async () => {
    seedSameDay({ morning: [ritual('x'), ritual('b')] });
    server().morning = ['x'];

    useRitualStore.getState().toggleRitual('b');
    await settled();

    expect(server().morning).toEqual(['x', 'b']);
    expect(applyCompletionChange).toHaveBeenCalledWith({ uid: 'u1', dayId: getTodayId(), window: 'morning', ritualId: 'b', kind: 'add' });
  });

  it('keeps unsaved ticks in two windows and sends them again (review #1)', async () => {
    seedSameDay({ morning: [ritual('m')], afternoon: [ritual('a')] });
    h.fail = true;
    useRitualStore.getState().toggleRitual('m');
    await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));
    useRitualStore.getState().setTimeSegment('afternoon');
    useRitualStore.getState().toggleRitual('a');
    await settled('afternoon');

    h.fail = false;
    await refreshOnForeground();

    expect(doneIds('morning')).toEqual(['m']);
    expect(doneIds('afternoon')).toEqual(['a']);
    await vi.waitFor(() => expect(server()).toMatchObject({ morning: ['m'], afternoon: ['a'] }));
    await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBeNull());
  });

  it('keeps a tap whose write is in flight across the read', async () => {
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    const open = holdWrites();
    useRitualStore.getState().toggleRitual('b');

    await refreshOnForeground();
    expect(doneIds('morning')).toEqual(['b']);

    open();
    await vi.waitFor(() => expect(server().morning).toEqual(['b']));
  });

  it('keeps a tap whose write lands while the read is in flight', async () => {
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    const read = holdRead();

    const refresh = refreshOnForeground();
    useRitualStore.getState().toggleRitual('b');
    await settled();
    read.release(); // served before the tap's write landed
    await refresh;

    expect(doneIds('morning')).toEqual(['b']);
  });

  it('takes a completion another device cleared, for a ritual this device did not touch', async () => {
    seedSameDay({ morning: [ritual('a', true)] }, { ...none(), morning: ['a'] });
    server().morning = [];

    await refreshOnForeground();

    expect(doneIds('morning')).toEqual([]);
  });

  it('reports a failed read and leaves the day as it was', async () => {
    seedSameDay({ morning: [ritual('a', true)] }, { ...none(), morning: ['a'] });
    loadCompletions.mockRejectedValueOnce(new Error('offline'));

    await refreshOnForeground();

    expect(reportHandledError).toHaveBeenCalled();
    expect(doneIds('morning')).toEqual(['a']);
  });

  it('reads today from the server, not the offline cache (review B)', async () => {
    seedSameDay({ morning: [ritual('a')] });
    await refreshOnForeground();
    expect(loadCompletions).toHaveBeenCalledWith('u1', { fromServer: true });
  });

  it('an offline read leaves the day alone and a pending untick is still sent later (review B)', async () => {
    seedSameDay({ morning: [ritual('x', true), ritual('y', true)] }, { ...none(), morning: ['x', 'y'] });
    const history = { [getTodayId()]: 'kept' as const, '2026-10-15': 'kept' as const };
    useRitualStore.setState({ completions: history });
    h.fail = true;
    useRitualStore.getState().toggleRitual('x');
    await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));
    loadCompletions.mockRejectedValueOnce({ code: 'unavailable', message: 'Failed to get documents from server. (However, these documents may exist in the local cache.)' });

    await refreshOnForeground();

    const state = useRitualStore.getState();
    expect(state.todayCompleted.morning).toEqual(['y']);
    expect(state.completions).toEqual(history);
    // Offline is expected, not an error worth a Sentry event; other read failures still report.
    expect(reportHandledError).not.toHaveBeenCalledWith('Same-day completion refresh failed', expect.anything());
    h.fail = false;
    await refreshOnForeground();
    await vi.waitFor(() => expect(server().morning).toEqual(['y']));
    expect(doneIds('morning')).toEqual(['y']);
  });

  it('a failed tap is sent again with the next tap', async () => {
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    h.fail = true;
    useRitualStore.getState().toggleRitual('a');
    await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));

    h.fail = false;
    useRitualStore.getState().toggleRitual('b');

    await vi.waitFor(() => expect([...server().morning].sort()).toEqual(['a', 'b']));
    await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBeNull());
  });

  it('keeps the server\'s id for a ritual this device has not loaded through later taps (review C-a)', async () => {
    seedSameDay({ morning: [ritual('b')] });
    server().morning = ['ghost'];

    await refreshOnForeground();
    expect(useRitualStore.getState().todayCompleted.morning).toEqual(['ghost']);
    useRitualStore.getState().toggleRitual('b');
    await settled();
    useRitualStore.getState().toggleRitual('b');
    await settled();

    expect(server().morning).toEqual(['ghost']);
    expect(useRitualStore.getState().completions[getTodayId()]).toBe('kept');
  });

  it('a pack switch and then a foreground remove nothing from the server (review C-c)', async () => {
    seedSameDay({ morning: [ritual('a', true)] }, { ...none(), morning: ['a'] });
    useRitualStore.setState({ completions: { [getTodayId()]: 'kept' } });
    // The switch replaces the rituals; today's completion doc is left as it was.
    useRitualStore.setState({ rituals: { morning: [ritual('p1'), ritual('p2')], afternoon: [], evening: [] } });

    await refreshOnForeground();
    useRitualStore.getState().toggleRitual('p1');
    await settled();

    expect(server().morning).toEqual(['a', 'p1']);
    expect(useRitualStore.getState().completions[getTodayId()]).toBe('kept');
  });

  it('an older read that resolves last does not overwrite a newer one (#1064)', async () => {
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    const older = holdRead(); // the server held nothing yet
    const first = refreshOnForeground();
    server().morning = ['a']; // another device completes a
    await refreshOnForeground();
    expect(doneIds('morning')).toEqual(['a']);

    older.release();
    await first;

    expect(doneIds('morning')).toEqual(['a']);
    expect(useRitualStore.getState().todayCompleted.morning).toEqual(['a']);
  });

  it('a done ritual moved to another window during a refresh still shows done there (#1064)', async () => {
    seedSameDay({ morning: [ritual('a', true)] }, { ...none(), morning: ['a'] });
    let landDefinition!: () => void;
    vi.mocked(writeRitual).mockReturnValueOnce(new Promise<void>((resolve) => { landDefinition = resolve; }));

    const move = useRitualStore.getState().updateRitual('a', {}, 'evening');
    await refreshOnForeground(); // the server still has a done in morning, nothing in evening
    landDefinition();
    expect(await move).toBe(true);
    await settled('evening');
    await settled('morning');

    expect(doneIds('evening')).toEqual(['a']);
    expect(server()).toMatchObject({ morning: [], evening: ['a'] });
  });

  it('does nothing before the first load', async () => {
    useRitualStore.setState({ uid: 'u1', completionsDay: null });
    await refreshOnForeground();
    expect(loadCompletions).not.toHaveBeenCalled();
  });
});

describe('foreground on a later day (SIM-238 review #3)', () => {
  const D1 = '2026-10-16';
  const D2 = '2026-10-17';

  it('rolls over and opens on the window matching the clock', async () => {
    vi.setSystemTime(new Date(2026, 9, 16, 21));
    seedSameDay({ morning: [ritual('a')], evening: [ritual('e', true)] }, { ...none(), evening: ['e'] });
    useRitualStore.getState().setTimeSegment('evening');
    vi.setSystemTime(new Date(2026, 9, 17, 8));
    loadRituals.mockResolvedValue({
      rituals: { morning: [ritual('a')], afternoon: [], evening: [ritual('e')] },
      activePackId: 'slow',
    });

    await refreshOnForeground();

    const state = useRitualStore.getState();
    expect(state.timeSegment).toBe('morning');
    expect(state.completionsDay).toBe(getTodayId());
    expect(state.rituals.evening[0].done).toBe(false);
  });

  it('a same-day resume keeps the window the person chose', async () => {
    vi.setSystemTime(new Date(2026, 9, 16, 8));
    seedSameDay({ morning: [ritual('a')] });
    useRitualStore.getState().setTimeSegment('evening');

    await refreshOnForeground();

    expect(useRitualStore.getState().timeSegment).toBe('evening');
  });

  /** Yesterday evening with nothing done, then a resume at 08:00 whose server read is held open. */
  function seedRolloverWithHeldRead() {
    vi.setSystemTime(new Date(2026, 9, 16, 21));
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    vi.setSystemTime(new Date(2026, 9, 17, 8));
    loadRituals.mockResolvedValue({ rituals: { morning: [ritual('a'), ritual('b')], afternoon: [], evening: [] }, activePackId: 'slow' });
    return holdRead();
  }

  it('a tick whose write lands after a slow rollover read survives the next tick (review B)', async () => {
    const read = seedRolloverWithHeldRead();
    const open = holdWrites();

    const refresh = refreshOnForeground();
    useRitualStore.getState().toggleRitual('a');
    read.release(); // the snapshot predates A's write
    await vi.waitFor(() => expect(loadRituals).toHaveBeenCalled());
    open();
    await refresh;
    await settled();
    expect(doneIds('morning')).toEqual(['a']);

    useRitualStore.getState().toggleRitual('b');
    await settled();

    expect(server(D2).morning).toEqual(['a', 'b']);
    expect(doneIds('morning')).toEqual(['a', 'b']);
  });

  it('a tick whose write lands during a slow rollover read survives the next tick (review B)', async () => {
    const read = seedRolloverWithHeldRead();

    const refresh = refreshOnForeground();
    useRitualStore.getState().toggleRitual('a');
    await settled();
    read.release(); // served before A's write landed
    await refresh;
    expect(doneIds('morning')).toEqual(['a']);

    useRitualStore.getState().toggleRitual('b');
    await settled();

    expect(server(D2).morning).toEqual(['a', 'b']);
    expect(doneIds('morning')).toEqual(['a', 'b']);
  });

  it('taps queued before midnight land on their own day, and the new day starts clean (review C-b)', async () => {
    vi.setSystemTime(new Date(2026, 9, 16, 23, 59));
    seedSameDay({ morning: [ritual('a'), ritual('b')] });
    const open = holdWrites();
    useRitualStore.getState().toggleRitual('a');
    useRitualStore.getState().toggleRitual('b'); // queued behind a; runs after midnight

    vi.setSystemTime(new Date(2026, 9, 17, 0, 1));
    loadRituals.mockResolvedValue({ rituals: { morning: [ritual('a'), ritual('b')], afternoon: [], evening: [] }, activePackId: 'slow' });
    await refreshOnForeground();
    open();
    await settled('morning', D1);
    useRitualStore.getState().toggleRitual('b');
    await settled('morning', D2);

    expect(server(D1).morning).toEqual(['a', 'b']);
    expect(server(D2).morning).toEqual(['b']);
    expect(doneIds('morning')).toEqual(['b']);
  });
});
