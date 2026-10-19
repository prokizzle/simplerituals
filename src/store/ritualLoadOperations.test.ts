import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rituals: [] as unknown[],
  report: vi.fn(),
}));

vi.mock('../firebase/config', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getDocs: async (path: string) => {
    const docs = path.endsWith('/profile') ? [] : h.rituals.map((raw) => ({ data: () => raw }));
    return { empty: docs.length === 0, docs, forEach: (fn: (d: unknown) => void) => docs.forEach(fn) };
  },
}));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: (...a: unknown[]) => h.report(...a) }));

import { fetchRituals } from './ritualLoadOperations';

const ritual = (fields: Record<string, unknown>) => ({
  id: 'r1', title: 'Synthetic stretch', subtitle: '', displayTime: '', tier: 'must',
  timeOfDay: 'morning', position: 0, listId: 'default-morning', uid: 'u1', ...fields,
});

beforeEach(() => {
  h.report.mockReset();
  h.rituals = [];
});

// SIM-206: Firestore read-back was cast to the DTO and never checked.
describe('fetchRituals', () => {
  it('loads well-formed documents and reports nothing', async () => {
    h.rituals = [ritual({ id: 'b', position: 1 }), ritual({ id: 'a', position: 0 }), ritual({ id: 'e', timeOfDay: 'evening' })];
    const { rituals } = await fetchRituals('u1');
    expect(rituals.morning.map((r) => r.id)).toEqual(['a', 'b']);
    expect(rituals.evening.map((r) => r.id)).toEqual(['e']);
    expect(h.report).not.toHaveBeenCalled();
  });

  it('skips a malformed document, a missing field and an unknown window, and reports them once', async () => {
    const { tier: _tier, ...noTier } = ritual({ id: 'no-tier' });
    h.rituals = [ritual({ id: 'kept' }), 'not a document', noTier, ritual({ id: 'night', timeOfDay: 'night' })];

    const { rituals } = await fetchRituals('u1');

    expect(rituals).toEqual({
      morning: [{ id: 'kept', n: 'Synthetic stretch', sub: '', t: '', tier: 'must', done: false }],
      afternoon: [],
      evening: [],
    });
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report).toHaveBeenCalledWith('Ritual read-back skipped malformed rows', expect.any(Error), {
      backend: 'firebase', skipped: 3, failedChecks: 'document,tier,timeOfDay',
    });
  });

  it('never puts a ritual\'s own text in the report', async () => {
    h.rituals = [ritual({ id: 'private', title: 'A private synthetic title', tier: 'later' })];
    await fetchRituals('u1');
    expect(JSON.stringify(h.report.mock.calls)).not.toContain('private');
  });
});
