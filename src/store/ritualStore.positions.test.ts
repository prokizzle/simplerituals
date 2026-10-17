import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ritual, TimeOfDay } from '../data/rituals';

// A fake server: one row per ritual, holding its window and saved position.
const server = vi.hoisted(() => new Map<string, { ritual: Ritual; window: string; position: number }>());
const writes = vi.hoisted(() => ({
  writeRitual: vi.fn(async (ritual: Ritual, window: string, position: number) => {
    server.set(ritual.id, { ritual, window, position });
  }),
  writeRitualOrder: vi.fn(async (rituals: Ritual[], window: string) => {
    rituals.forEach((ritual, position) => { server.set(ritual.id, { ritual, window, position }); });
  }),
  writeRitualPositions: vi.fn(async (ids: string[], window: string) => {
    // Like the transaction: only a ritual the server still has in this window is renumbered.
    ids.forEach((id, position) => {
      const row = server.get(id);
      if (row?.window === window) server.set(id, { ...row, position });
    });
  }),
  deleteRitual: vi.fn(async (_uid: string, id: string) => { server.delete(id); }),
  writeCompletion: vi.fn(async () => {}),
}));
vi.mock('../backend/writes', () => writes);
vi.mock('./journalRefresh', () => ({ refreshSourceJournal: vi.fn(async () => {}) }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: vi.fn() }));

import { useRitualStore } from './ritualStore';
import { reportHandledError } from '../utils/reportHandledError';

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const ritual = (id: string, tier: Ritual['tier'] = 'must'): Ritual => (
  { id, n: id, sub: '', t: '', tier, done: false }
);

/** What a reload would show: each window sorted by saved position. */
function reload(): Record<TimeOfDay, string[]> {
  const rows = [...server.values()];
  return Object.fromEntries(WINDOWS.map((w) => [
    w,
    rows.filter((row) => row.window === w).sort((a, b) => a.position - b.position).map((row) => row.ritual.id),
  ])) as Record<TimeOfDay, string[]>;
}

function positionsIn(window: TimeOfDay): number[] {
  return [...server.values()].filter((row) => row.window === window).map((row) => row.position).sort();
}

function seed(morning: Ritual[], evening: Ritual[] = []) {
  server.clear();
  morning.forEach((r, position) => { server.set(r.id, { ritual: r, window: 'morning', position }); });
  evening.forEach((r, position) => { server.set(r.id, { ritual: r, window: 'evening', position }); });
  useRitualStore.setState({
    uid: 'u1',
    timeSegment: 'morning',
    activePackId: null,
    rituals: { morning, afternoon: [], evening },
  });
}

const inSession = () => {
  const { rituals } = useRitualStore.getState();
  return Object.fromEntries(WINDOWS.map((w) => [w, rituals[w].map((r) => r.id)]));
};

describe('saved positions stay unique and contiguous (SIM-238)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delete then add leaves no shared position, and a reload reproduces the session', async () => {
    seed([ritual('a'), ritual('b'), ritual('c')]);
    expect(await useRitualStore.getState().deleteRitual('a')).toBe(true);
    expect(await useRitualStore.getState().addRitual(ritual('d'), 'morning')).toBe(true);

    await vi.waitFor(() => expect(positionsIn('morning')).toEqual([0, 1, 2]));
    expect(reload()).toEqual(inSession());
  });

  it('delete renumbers the rest of the window', async () => {
    seed([ritual('a'), ritual('b'), ritual('c')]);
    await useRitualStore.getState().deleteRitual('b');
    await vi.waitFor(() => expect(server.get('c')?.position).toBe(1));
  });

  it('a legacy collision is repaired by the next add', async () => {
    seed([ritual('a'), ritual('b')]);
    server.set('b', { ...server.get('b')!, position: 0 });
    await useRitualStore.getState().addRitual(ritual('c'), 'morning');
    await vi.waitFor(() => expect(positionsIn('morning')).toEqual([0, 1, 2]));
    expect(reload()).toEqual(inSession());
  });

  it('an edit in place keeps the window contiguous', async () => {
    seed([ritual('a'), ritual('b', 'should')]);
    server.set('a', { ...server.get('a')!, position: 5 });
    await useRitualStore.getState().updateRitual('b', { tier: 'must' });
    await vi.waitFor(() => expect(positionsIn('morning')).toEqual([0, 1]));
    expect(reload()).toEqual(inSession());
  });

  it('a cross-window move renumbers both windows', async () => {
    seed([ritual('a'), ritual('b'), ritual('c')], [ritual('e')]);
    expect(await useRitualStore.getState().updateRitual('a', { n: 'moved' }, 'evening')).toBe(true);
    await vi.waitFor(() => expect(positionsIn('morning')).toEqual([0, 1]));
    await vi.waitFor(() => expect(positionsIn('evening')).toEqual([0, 1]));
    expect(reload()).toEqual(inSession());
  });

  it('a failed renumber after a delete does not undo the delete', async () => {
    seed([ritual('a'), ritual('b')]);
    writes.writeRitualPositions.mockRejectedValueOnce(new Error('offline'));
    expect(await useRitualStore.getState().deleteRitual('a')).toBe(true);
    await vi.waitFor(() => expect(reportHandledError).toHaveBeenCalled());
    expect(inSession().morning).toEqual(['b']);
  });

  it('a renumber that never settles does not hold up or undo the delete', async () => {
    seed([ritual('a'), ritual('b')]);
    let settle!: () => void;
    writes.writeRitualPositions.mockReturnValueOnce(new Promise<void>((resolve) => { settle = resolve; }));
    expect(await useRitualStore.getState().deleteRitual('a')).toBe(true);
    expect(inSession().morning).toEqual(['b']);
    expect(server.has('a')).toBe(false);
    settle(); // the queue key is shared across tests
  });

  it('never brings back a sibling deleted on another device, or reverts its rename', async () => {
    seed([ritual('a'), ritual('b'), ritual('c')]);
    server.delete('b'); // deleted elsewhere; this device still lists it
    server.set('c', { ...server.get('c')!, ritual: { ...ritual('c'), n: 'renamed elsewhere' } });

    await useRitualStore.getState().addRitual(ritual('d'), 'morning');
    await vi.waitFor(() => expect(writes.writeRitualPositions).toHaveBeenCalled());

    expect(server.has('b')).toBe(false);
    expect(server.get('c')?.ritual.n).toBe('renamed elsewhere');
  });

  it('a sibling another device moved to another window keeps the position it got there (#1064)', async () => {
    seed([ritual('b'), ritual('a'), ritual('c')], [ritual('e')]);
    // Another device moved b to evening, after e; this device still lists it in morning.
    server.set('b', { ritual: ritual('b'), window: 'evening', position: 1 });

    await useRitualStore.getState().deleteRitual('c');
    await vi.waitFor(() => expect(writes.writeRitualPositions).toHaveBeenCalledWith(['b', 'a'], 'morning', 'u1'));

    expect(server.get('b')).toMatchObject({ window: 'evening', position: 1 });
    expect(positionsIn('evening')).toEqual([0, 1]);
  });
});
