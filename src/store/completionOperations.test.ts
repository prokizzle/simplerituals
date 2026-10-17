import { describe, it, expect, vi, beforeEach } from 'vitest';

const getDocsMock = vi.fn();
const getDocsFromServerMock = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((..._args: unknown[]) => ({})),
  getDocs: (...args: unknown[]) => getDocsMock(...args),
  getDocsFromServer: (...args: unknown[]) => getDocsFromServerMock(...args),
}));

vi.mock('../firebase/config', () => ({ db: {} }));

import { fetchCompletions } from './completionOperations';
import { getTodayDateId } from '../utils/dateUtils';

function makeSnapshot(
  docs: Array<{ dateId: string; completedIds?: string[]; timeOfDay?: string }>,
) {
  return {
    forEach: (cb: (d: { data: () => unknown }) => void) => {
      docs.forEach((data) => cb({ data: () => data }));
    },
  };
}

describe('fetchCompletions', () => {
  beforeEach(() => {
    getDocsMock.mockReset();
  });

  it('returns empty byDate when no docs', async () => {
    getDocsMock.mockResolvedValue(makeSnapshot([]));
    expect((await fetchCompletions('uid1')).byDate).toEqual({});
  });

  it('marks day as kept when completedIds non-empty', async () => {
    getDocsMock.mockResolvedValue(
      makeSnapshot([{ dateId: '2026-06-01', completedIds: ['r1'] }]),
    );
    expect((await fetchCompletions('uid1')).byDate).toEqual({ '2026-06-01': 'kept' });
  });

  it('marks day as missed when completedIds empty', async () => {
    getDocsMock.mockResolvedValue(
      makeSnapshot([{ dateId: '2026-06-02', completedIds: [] }]),
    );
    expect((await fetchCompletions('uid1')).byDate).toEqual({ '2026-06-02': 'missed' });
  });

  it('prefers kept when any window for a day had completions', async () => {
    getDocsMock.mockResolvedValue(
      makeSnapshot([
        { dateId: '2026-06-03', completedIds: [] },
        { dateId: '2026-06-03', completedIds: ['r1'] },
      ]),
    );
    expect((await fetchCompletions('uid1')).byDate).toEqual({ '2026-06-03': 'kept' });
  });

  it('skips docs without dateId', async () => {
    getDocsMock.mockResolvedValue(
      makeSnapshot([{ dateId: '', completedIds: ['r1'] }]),
    );
    expect((await fetchCompletions('uid1')).byDate).toEqual({});
  });

  it("extracts today's completed ids per window", async () => {
    const today = getTodayDateId();
    getDocsMock.mockResolvedValue(
      makeSnapshot([
        { dateId: today, completedIds: ['m1', 'm2'], timeOfDay: 'morning' },
        { dateId: today, completedIds: ['e1'], timeOfDay: 'evening' },
        { dateId: '2026-01-01', completedIds: ['old'], timeOfDay: 'morning' },
      ]),
    );
    const result = await fetchCompletions('uid1');
    expect(result.today).toEqual({ morning: ['m1', 'm2'], afternoon: [], evening: ['e1'] });
  });
});

// SIM-238 review B: offline, getDocs resolves from React Native's eager-GC memory cache, usually
// empty, instead of rejecting. A foreground refresh must not take that for the server's answer.
describe('fetchCompletions from the server', () => {
  beforeEach(() => {
    getDocsMock.mockReset();
    getDocsFromServerMock.mockReset();
  });

  it('reads the server, never the cache, when asked to', async () => {
    getDocsFromServerMock.mockResolvedValue(makeSnapshot([{ dateId: '2026-06-01', completedIds: ['a'] }]));
    const result = await fetchCompletions('uid1', { fromServer: true });
    expect(result.byDate).toEqual({ '2026-06-01': 'kept' });
    expect(getDocsMock).not.toHaveBeenCalled();
  });

  it('rejects offline instead of answering from the cache', async () => {
    getDocsFromServerMock.mockRejectedValue({ code: 'unavailable' });
    await expect(fetchCompletions('uid1', { fromServer: true })).rejects.toEqual({ code: 'unavailable' });
    expect(getDocsMock).not.toHaveBeenCalled();
  });

  it('keeps the cache-allowed read by default', async () => {
    getDocsMock.mockResolvedValue(makeSnapshot([]));
    await fetchCompletions('uid1');
    expect(getDocsFromServerMock).not.toHaveBeenCalled();
  });
});
