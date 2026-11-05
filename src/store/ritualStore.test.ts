import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { Ritual, Tier, TimeOfDay } from '../data/rituals';
import {
  getTodayId,
  ritualToDTO,
  flipRitualDone,
  collectCompletedIds,
} from './ritualStore';
import { dtoToRitual, inferTimeOfDay } from '../utils/ritualUtils';

// ---------- Test fixtures ----------

const makeRitual = (overrides: Partial<Ritual> = {}): Ritual => ({
  id: 'r1',
  n: 'Test',
  sub: 'Test subtitle',
  t: '08:00',
  tier: 'must',
  done: false,
  ...overrides,
});

// ================================================================
// getTodayId
// ================================================================
describe('getTodayId', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns YYYY-MM-DD format', () => {
    vi.setSystemTime(new Date(2026, 5, 8)); // June 8, 2026
    expect(getTodayId()).toBe('2026-06-08');
  });

  it('zero-pads single-digit months', () => {
    vi.setSystemTime(new Date(2026, 0, 5)); // Jan 5
    expect(getTodayId()).toBe('2026-01-05');
  });

  it('zero-pads single-digit days', () => {
    vi.setSystemTime(new Date(2026, 11, 3)); // Dec 3
    expect(getTodayId()).toBe('2026-12-03');
  });

  it('handles double-digit months and days normally', () => {
    vi.setSystemTime(new Date(2026, 9, 25)); // Oct 25
    expect(getTodayId()).toBe('2026-10-25');
  });
});

// ================================================================
// ritualToDTO
// ================================================================
describe('ritualToDTO', () => {
  it('maps n→title, sub→subtitle, t→displayTime', () => {
    const ritual = makeRitual({ n: 'Drink water', sub: 'on waking', t: '06:45' });
    const dto = ritualToDTO(ritual, 'morning', 0, 'uid-1');
    expect(dto.title).toBe('Drink water');
    expect(dto.subtitle).toBe('on waking');
    expect(dto.displayTime).toBe('06:45');
  });

  it('preserves tier and does not persist done', () => {
    const ritual = makeRitual({ tier: 'should', done: true });
    const dto = ritualToDTO(ritual, 'afternoon', 2, 'uid-1');
    expect(dto.tier).toBe('should');
    expect('done' in dto).toBe(false);
  });

  it('includes timeOfDay, position, listId, uid', () => {
    const ritual = makeRitual();
    const dto = ritualToDTO(ritual, 'evening', 5, 'uid-abc');
    expect(dto.timeOfDay).toBe('evening');
    expect(dto.position).toBe(5);
    expect(dto.listId).toBe('default-evening');
    expect(dto.uid).toBe('uid-abc');
  });
});

// ================================================================
// dtoToRitual
// ================================================================
describe('dtoToRitual', () => {
  it('maps title→n, subtitle→sub, displayTime→t', () => {
    const dto = {
      id: 'abc',
      title: 'Breathe',
      subtitle: 'slowly',
      displayTime: '07:00',
      tier: 'must' as Tier,
      timeOfDay: 'morning' as TimeOfDay,
      position: 0,
      listId: 'default-morning',
      uid: 'u1',
    };
    const ritual = dtoToRitual(dto);
    expect(ritual.n).toBe('Breathe');
    expect(ritual.sub).toBe('slowly');
    expect(ritual.t).toBe('07:00');
  });

  it('round-trips durable fields through ritualToDTO (done not persisted)', () => {
    const original = makeRitual({ id: 'r99', n: 'Original', sub: 'sub', t: '12:00', tier: 'could', done: true });
    const dto = ritualToDTO(original, 'morning', 0, 'u1');
    const roundtripped = dtoToRitual(dto);
    expect(roundtripped.n).toBe(original.n);
    expect(roundtripped.sub).toBe(original.sub);
    expect(roundtripped.t).toBe(original.t);
    expect(roundtripped.tier).toBe(original.tier);
    expect(roundtripped.done).toBe(false);
  });
});

// ================================================================
// inferTimeOfDay
// ================================================================
describe('inferTimeOfDay', () => {
  it('returns packTone when displayTime is empty', () => {
    expect(inferTimeOfDay('', 'morning')).toBe('morning');
    expect(inferTimeOfDay('', 'evening')).toBe('evening');
  });

  it('06:00 returns morning', () => {
    expect(inferTimeOfDay('06:00', 'afternoon')).toBe('morning');
  });

  it('11:59 returns morning', () => {
    expect(inferTimeOfDay('11:59', 'afternoon')).toBe('morning');
  });

  it('12:00 returns afternoon', () => {
    expect(inferTimeOfDay('12:00', 'morning')).toBe('afternoon');
  });

  it('18:59 returns afternoon', () => {
    expect(inferTimeOfDay('18:59', 'morning')).toBe('afternoon');
  });

  it('19:00 returns evening', () => {
    expect(inferTimeOfDay('19:00', 'morning')).toBe('evening');
  });

  it('05:59 returns evening', () => {
    expect(inferTimeOfDay('05:59', 'morning')).toBe('evening');
  });

  it('00:00 returns evening', () => {
    expect(inferTimeOfDay('00:00', 'afternoon')).toBe('evening');
  });
});

// ================================================================
// flipRitualDone
// ================================================================
describe('flipRitualDone', () => {
  it('toggles done from false to true', () => {
    const list = [makeRitual({ id: 'a', done: false })];
    const result = flipRitualDone(list, 'a');
    expect(result[0].done).toBe(true);
  });

  it('toggles done from true to false', () => {
    const list = [makeRitual({ id: 'a', done: true })];
    const result = flipRitualDone(list, 'a');
    expect(result[0].done).toBe(false);
  });

  it('does not mutate original list', () => {
    const list = [makeRitual({ id: 'a', done: false })];
    flipRitualDone(list, 'a');
    expect(list[0].done).toBe(false);
  });

  it('only toggles matching id', () => {
    const list = [
      makeRitual({ id: 'a', done: false }),
      makeRitual({ id: 'b', done: false }),
    ];
    const result = flipRitualDone(list, 'a');
    expect(result[0].done).toBe(true);
    expect(result[1].done).toBe(false);
  });

  it('returns new array', () => {
    const list = [makeRitual()];
    expect(flipRitualDone(list, 'r1')).not.toBe(list);
  });
});

// ================================================================
// collectCompletedIds
// ================================================================
describe('collectCompletedIds', () => {
  it('returns ids of done rituals', () => {
    const list = [
      makeRitual({ id: 'a', done: true }),
      makeRitual({ id: 'b', done: false }),
      makeRitual({ id: 'c', done: true }),
    ];
    expect(collectCompletedIds(list)).toEqual(['a', 'c']);
  });

  it('returns empty array when none done', () => {
    const list = [makeRitual({ id: 'a', done: false })];
    expect(collectCompletedIds(list)).toEqual([]);
  });

  it('returns empty array for empty list', () => {
    expect(collectCompletedIds([])).toEqual([]);
  });
});

// ================================================================
// Store integration tests (Zustand store with mocked Firebase)
// ================================================================

// Firebase must be mocked BEFORE the store module is imported, since
// the store initializes Firebase connections at module evaluation time.
const batchCommit = vi.hoisted(() => vi.fn());
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'mocked-collection'),
  doc: vi.fn(() => 'mocked-doc'),
  getDocs: vi.fn(async () => ({ forEach: vi.fn(), empty: true, docs: [] })),
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  writeBatch: vi.fn(() => ({ set: vi.fn(), update: vi.fn(), commit: batchCommit })),
  // A completion add is a setDoc merge, so the failure injections below reach it (SIM-238).
  arrayUnion: (...ids: string[]) => ({ union: ids }),
  arrayRemove: (...ids: string[]) => ({ remove: ids }),
  runTransaction: vi.fn(async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({
    get: async () => ({ exists: () => false, data: () => ({}) }),
    update: vi.fn(),
    delete: vi.fn(),
  })),
}));

const maybeRequestReview = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../review/reviewPrompt', () => ({ maybeRequestReview }));

const trackUsage = vi.hoisted(() => vi.fn());
vi.mock('../analytics/analytics', () => ({ track: trackUsage }));

vi.mock('../firebase/config', () => ({
  db: {},
  auth: {},
  ensureAuthenticated: vi.fn(async () => 'test-uid'),
}));

import { useRitualStore } from './ritualStore';
import { WRITE_TIMEOUT_MS } from './writeTimeout';
import { deleteDoc, setDoc, writeBatch } from 'firebase/firestore';
import * as Haptics from 'expo-haptics';

describe('useRitualStore (integration)', () => {
  beforeEach(() => {
    // Reset store to initial state
    useRitualStore.setState({
      uid: null,
      isAuthenticated: false,
      isLoading: true,
      rituals: {
        morning: [
          { id: 'm1', n: 'Test', sub: 'test', t: '08:00', tier: 'must', done: false },
        ],
        afternoon: [],
        evening: [],
      },
      timeSegment: 'morning',
      activePackId: 'slow',
      isSwitching: false,
      error: null,
      todayCompleted: { morning: [], afternoon: [], evening: [] },
      completionOps: [],
    });
    vi.clearAllMocks();
    batchCommit.mockResolvedValue(undefined);
  });

  describe('setTimeSegment', () => {
    it('updates timeSegment', () => {
      useRitualStore.getState().setTimeSegment('evening');
      expect(useRitualStore.getState().timeSegment).toBe('evening');
    });
  });

  describe('toggleRitual', () => {
    it('flips done state on matching ritual', () => {
      useRitualStore.getState().toggleRitual('m1');
      const rituals = useRitualStore.getState().rituals;
      expect(rituals.morning[0].done).toBe(true);
    });

    it('reports a completion with its part of the day, tier and done count, and an undo, never the ritual (decision 035)', () => {
      useRitualStore.setState({
        timeSegment: 'morning',
        rituals: {
          morning: [
            { id: 'm1', n: 'Stretch for ten minutes', sub: '', t: '08:00', tier: 'must', done: false },
            { id: 'm2', n: 'B', sub: '', t: '09:00', tier: 'should', done: true },
          ],
          afternoon: [],
          evening: [],
        },
      });
      trackUsage.mockClear();
      useRitualStore.getState().toggleRitual('m1');
      expect(trackUsage.mock.calls).toEqual([['ritual_completed', { window: 'morning', tier: 'must', count: 2 }]]);

      trackUsage.mockClear();
      useRitualStore.getState().toggleRitual('m1');
      expect(trackUsage.mock.calls).toEqual([['ritual_uncompleted', { window: 'morning' }]]);
    });

    it('plays one haptic per tap, and the success haptic when the window clears (SIM-186)', () => {
      useRitualStore.setState({
        rituals: {
          morning: [
            { id: 'm1', n: 'A', sub: '', t: '08:00', tier: 'must', done: false },
            { id: 'm2', n: 'B', sub: '', t: '09:00', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      useRitualStore.getState().toggleRitual('m1');
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
      expect(Haptics.notificationAsync).not.toHaveBeenCalled();

      useRitualStore.getState().toggleRitual('m2');
      expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);

      useRitualStore.getState().toggleRitual('m2');
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
      expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    });

    it('does not affect non-matching ritual', () => {
      useRitualStore.setState({
        rituals: {
          morning: [
            { id: 'm1', n: 'A', sub: '', t: '08:00', tier: 'must', done: false },
            { id: 'm2', n: 'B', sub: '', t: '09:00', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      useRitualStore.getState().toggleRitual('m1');
      const rituals = useRitualStore.getState().rituals;
      expect(rituals.morning[1].done).toBe(false);
    });

    it('exposes a retry state when completion persistence fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      useRitualStore.setState({
        uid: 'test-uid',
        completionSyncError: null,
        completionOps: [],
        rituals: {
          morning: [
            { id: 'm1', n: 'A', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      vi.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));

      useRitualStore.getState().toggleRitual('m1');
      await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));

      await useRitualStore.getState().retryCompletions();
      expect(useRitualStore.getState().completionSyncError).toBeNull();
      expect(useRitualStore.getState().completionOps.map((op) => op.status)).toEqual(['done']);
      consoleError.mockRestore();
    });
  });

  describe('review prompt on all-clear (SIM-187)', () => {
    const openMorning = () => useRitualStore.setState({
      uid: 'test-uid',
      completionSyncError: null,
      completions: { '2000-01-01': 'kept' },
      rituals: {
        morning: [{ id: 'm1', n: 'A', sub: '', t: '08:00', tier: 'must', done: false }],
        afternoon: [],
        evening: [],
      },
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('asks with the kept-day count once the clearing tap has saved', async () => {
      openMorning();

      useRitualStore.getState().toggleRitual('m1');
      await vi.waitFor(() => expect(maybeRequestReview).toHaveBeenCalledTimes(1));

      // The old day plus today, which the clearing tap just made kept.
      expect(maybeRequestReview).toHaveBeenCalledWith(2);
    });

    it('does not ask when the clearing tap failed to save', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      openMorning();
      vi.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));

      useRitualStore.getState().toggleRitual('m1');
      await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));
      await settle();

      expect(maybeRequestReview).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('does not ask for a tap that leaves the window open', async () => {
      openMorning();
      useRitualStore.setState((state) => ({
        rituals: {
          ...state.rituals,
          morning: [...state.rituals.morning, { id: 'm2', n: 'B', sub: '', t: '09:00', tier: 'must', done: false }],
        },
      }));

      useRitualStore.getState().toggleRitual('m1');
      await settle();

      expect(maybeRequestReview).not.toHaveBeenCalled();
    });
  });

  describe('postponeRitual', () => {
    it('moves a ritual to the end of its own tier and writes contiguous positions (SIM-238)', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 's', n: 'S', sub: '', t: '', tier: 'should', done: false },
            { id: 'c', n: 'C', sub: '', t: '', tier: 'could', done: false },
            { id: 'm1', n: 'M1', sub: '', t: '', tier: 'must', done: false },
            { id: 'm2', n: 'M2', sub: '', t: '', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      expect(await useRitualStore.getState().postponeRitual('m1')).toBe(true);
      expect(useRitualStore.getState().rituals.morning.map((r) => r.id))
        .toEqual(['m2', 'm1', 's', 'c']);
      const batch = vi.mocked(writeBatch).mock.results.at(-1)!.value as { set: Mock };
      expect(batch.set.mock.calls.map(([, dto]) => [dto.id, dto.position]))
        .toEqual([['m2', 0], ['m1', 1], ['s', 2], ['c', 3]]);
    });

    it('is a no-op with no server write when no other ritual in the tier is open (SIM-238)', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'A', sub: '', t: '', tier: 'must', done: false },
            { id: 'b', n: 'B', sub: '', t: '', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      const before = useRitualStore.getState().rituals.morning;
      expect(await useRitualStore.getState().postponeRitual('a')).toBe(true);
      expect(useRitualStore.getState().rituals.morning).toBe(before);
      expect(batchCommit).not.toHaveBeenCalled();
    });

    it('no-ops when id not found', async () => {
      expect(await useRitualStore.getState().postponeRitual('nonexistent')).toBe(true);
      const rituals = useRitualStore.getState().rituals;
      expect(rituals.morning).toHaveLength(1);
    });

    it('rolls back the full order when the batch commit fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'A', sub: '', t: '', tier: 'must', done: false },
            { id: 'b', n: 'B', sub: '', t: '', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      batchCommit.mockRejectedValueOnce(new Error('offline'));
      expect(await useRitualStore.getState().postponeRitual('a')).toBe(false);
      expect(useRitualStore.getState().rituals.morning.map(({ id }) => id))
        .toEqual(['a', 'b']);
      consoleError.mockRestore();
    });

    it('serializes rapid postpones so an earlier failure cannot clobber the next order', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectFirst!: (error: Error) => void;
      batchCommit
        .mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectFirst = reject; }))
        .mockResolvedValueOnce(undefined);
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: ['a', 'b', 'c'].map((id) => (
            { id, n: id, sub: '', t: '', tier: 'must' as const, done: false }
          )),
          afternoon: [],
          evening: [],
        },
      });

      const first = useRitualStore.getState().postponeRitual('a');
      const second = useRitualStore.getState().postponeRitual('b');
      await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledTimes(1));
      rejectFirst(new Error('offline'));

      expect(await first).toBe(false);
      expect(await second).toBe(true);
      expect(useRitualStore.getState().rituals.morning.map(({ id }) => id))
        .toEqual(['a', 'c', 'b']);
      consoleError.mockRestore();
    });

    it('preserves newer ritual state when a postpone rolls back', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectWrite!: (error: Error) => void;
      batchCommit.mockImplementationOnce(
        () => new Promise<void>((_, reject) => { rejectWrite = reject; }),
      );
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: ['a', 'b'].map((id) => (
            { id, n: id, sub: '', t: '', tier: 'must' as const, done: false }
          )),
          afternoon: [],
          evening: [],
        },
      });

      const postpone = useRitualStore.getState().postponeRitual('a');
      await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledOnce());
      useRitualStore.getState().toggleRitual('b');
      rejectWrite(new Error('offline'));

      expect(await postpone).toBe(false);
      expect(useRitualStore.getState().rituals.morning)
        .toMatchObject([{ id: 'a', done: false }, { id: 'b', done: true }]);
      consoleError.mockRestore();
    });
  });

  describe('addRitual', () => {
    it('appends new ritual with generated id', async () => {
      useRitualStore.setState({ uid: 'test-uid' });
      const initialLength = useRitualStore.getState().rituals.morning.length;
      await useRitualStore.getState().addRitual({
        n: 'New',
        sub: 'ritual',
        t: '11:00',
        tier: 'could',
        done: false,
      });
      const rituals = useRitualStore.getState().rituals;
      expect(rituals.morning).toHaveLength(initialLength + 1);
      const newRitual = rituals.morning[rituals.morning.length - 1];
      expect(newRitual.n).toBe('New');
      expect(newRitual.id).toMatch(/^x/);
    });

    it('adds a ritual to an explicitly selected window', async () => {
      useRitualStore.setState({ uid: 'test-uid' });
      await useRitualStore.getState().addRitual({
        n: 'Evening reset',
        sub: '',
        t: '20:00',
        tier: 'should',
        done: false,
      }, 'evening');
      expect(useRitualStore.getState().rituals.evening.at(-1)?.n).toBe('Evening reset');
      expect(useRitualStore.getState().rituals.morning).toHaveLength(1);
    });

    it('reports persistence failure and rolls back the optimistic ritual', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      useRitualStore.setState({ uid: 'test-uid' });
      vi.mocked(setDoc).mockRejectedValueOnce(new Error('write failed'));
      const initialLength = useRitualStore.getState().rituals.morning.length;

      const saved = await useRitualStore.getState().addRitual({
        n: 'Unsaved',
        sub: '',
        t: '09:00',
        tier: 'should',
        done: false,
      });

      expect(saved).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(initialLength);
      consoleError.mockRestore();
    });

    it('rolls back an optimistic ritual when authentication is unavailable', async () => {
      const initialLength = useRitualStore.getState().rituals.morning.length;

      const saved = await useRitualStore.getState().addRitual({
        n: 'Needs authentication',
        sub: '',
        t: '09:00',
        tier: 'should',
        done: false,
      });

      expect(saved).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(initialLength);
    });
  });

  describe('updateRitual', () => {
    it('updates the durable fields without changing completion state', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [],
          afternoon: [
            { id: 'a', n: 'Old name', sub: '', t: '12:00', tier: 'must', done: true },
          ],
          evening: [],
        },
      });

      const saved = await useRitualStore.getState().updateRitual('a', {
        n: 'New name',
        t: '12:30',
        tier: 'could',
      });

      expect(saved).toBe(true);
      expect(useRitualStore.getState().rituals.afternoon[0]).toMatchObject({
        n: 'New name',
        t: '12:30',
        tier: 'could',
        done: true,
      });
    });

    it('moves a ritual when its window changes', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'Move me', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      const saved = await useRitualStore.getState().updateRitual(
        'a',
        { t: '20:00' },
        'evening',
      );

      expect(saved).toBe(true);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(0);
      expect(useRitualStore.getState().rituals.evening[0]).toMatchObject({
        id: 'a',
        t: '20:00',
      });
    });

    it('reports persistence failure and rolls back an optimistic move', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      useRitualStore.setState({
        uid: 'test-uid',
        activePackId: 'slow',
        rituals: {
          morning: [
            { id: 'a', n: 'Move me', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      vi.mocked(setDoc).mockRejectedValueOnce(new Error('write failed'));

      const saved = await useRitualStore.getState().updateRitual(
        'a',
        { n: 'Unsaved move', t: '20:00' },
        'evening',
      );

      expect(saved).toBe(false);
      expect(useRitualStore.getState().rituals.morning[0]).toMatchObject({
        id: 'a',
        n: 'Move me',
        t: '08:00',
      });
      expect(useRitualStore.getState().rituals.evening).toHaveLength(0);
      expect(useRitualStore.getState().activePackId).toBe('slow');
      consoleError.mockRestore();
    });

    it('preserves a concurrent completion when an edit rolls back', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectWrite!: (error: Error) => void;
      vi.mocked(setDoc).mockImplementationOnce(() => new Promise((_, reject) => {
        rejectWrite = reject;
      }));
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'Original', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      const save = useRitualStore.getState().updateRitual('a', { n: 'Unsaved' });
      useRitualStore.getState().toggleRitual('a');
      rejectWrite(new Error('write failed'));

      expect(await save).toBe(false);
      expect(useRitualStore.getState().rituals.morning[0]).toMatchObject({
        n: 'Original',
        done: true,
      });
      consoleError.mockRestore();
    });

    it('does not keep an edit when authentication is unavailable', async () => {
      const saved = await useRitualStore.getState().updateRitual('m1', {
        n: 'Unsaved name',
      });

      expect(saved).toBe(false);
      expect(useRitualStore.getState().rituals.morning[0].n).toBe('Test');
    });
  });

  describe('deleteRitual', () => {
    it('removes ritual by id', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'A', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      const deleted = await useRitualStore.getState().deleteRitual('a');
      expect(deleted).toBe(true);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(0);
    });

    it('returns false when id not found', async () => {
      const initialLength = useRitualStore.getState().rituals.morning.length;
      const deleted = await useRitualStore.getState().deleteRitual('nonexistent');
      expect(deleted).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(initialLength);
    });

    it('finds and removes a ritual outside the selected window', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        timeSegment: 'morning',
        rituals: {
          morning: [],
          afternoon: [],
          evening: [
            { id: 'e1', n: 'Evening', sub: '', t: '20:00', tier: 'must', done: false },
          ],
        },
      });
      const deleted = await useRitualStore.getState().deleteRitual('e1');
      expect(deleted).toBe(true);
      expect(useRitualStore.getState().rituals.evening).toHaveLength(0);
    });

    it('reports persistence failure and restores an optimistic deletion', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      useRitualStore.setState({
        uid: 'test-uid',
        activePackId: 'slow',
        rituals: {
          morning: [
            { id: 'a', n: 'Keep me', sub: '', t: '08:00', tier: 'must', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });
      vi.mocked(deleteDoc).mockRejectedValueOnce(new Error('delete failed'));

      const deleted = await useRitualStore.getState().deleteRitual('a');

      expect(deleted).toBe(false);
      expect(useRitualStore.getState().rituals.morning[0]).toMatchObject({
        id: 'a',
        n: 'Keep me',
      });
      expect(useRitualStore.getState().activePackId).toBe('slow');
      consoleError.mockRestore();
    });

    it('preserves concurrent ritual changes when a deletion rolls back', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectDelete!: (error: Error) => void;
      vi.mocked(deleteDoc).mockImplementationOnce(() => new Promise((_, reject) => {
        rejectDelete = reject;
      }));
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [
            { id: 'a', n: 'Restore me', sub: '', t: '08:00', tier: 'must', done: false },
            { id: 'b', n: 'Keep change', sub: '', t: '09:00', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      const deletion = useRitualStore.getState().deleteRitual('a');
      useRitualStore.getState().toggleRitual('b');
      rejectDelete(new Error('delete failed'));

      expect(await deletion).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toEqual([
        expect.objectContaining({ id: 'a' }),
        expect.objectContaining({ id: 'b', done: true }),
      ]);
      consoleError.mockRestore();
    });

    it('does not keep a deletion when authentication is unavailable', async () => {
      const deleted = await useRitualStore.getState().deleteRitual('m1');

      expect(deleted).toBe(false);
      expect(useRitualStore.getState().rituals.morning[0].id).toBe('m1');
    });
  });

  // Firestore's RN memory cache never settles a write issued while offline, so
  // without a deadline the editor's await hangs and its Cancel stays disabled.
  describe('offline writes (never-settling Firestore promises)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('gives up on an add that never settles and rolls the ritual back', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(setDoc).mockImplementationOnce(() => new Promise(() => {}));
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: { morning: [], afternoon: [], evening: [] },
        activePackId: 'slow',
      });

      const save = useRitualStore.getState().addRitual({
        n: 'Offline', sub: '', t: '08:00', tier: 'must', done: false,
      }, 'morning');
      // Shown at once, counted as unsettled until the save gives up (goodparts-1fnw).
      expect(useRitualStore.getState().addsInFlight).toBe(1);
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);

      expect(await save).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(0);
      expect(useRitualStore.getState().addsInFlight).toBe(0);
      expect(useRitualStore.getState().activePackId).toBe('slow');
      consoleError.mockRestore();
    });

    it('reports an add that gave up and then committed late as saved (Sentry on #1390)', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let commit: () => void = () => {};
      vi.mocked(setDoc).mockImplementationOnce(() => new Promise<void>((resolve) => { commit = resolve; }));
      useRitualStore.setState({ uid: 'test-uid', rituals: { morning: [], afternoon: [], evening: [] } });
      trackUsage.mockClear();

      const save = useRitualStore.getState().addRitual({
        n: 'Slow network', sub: '', t: '08:00', tier: 'should', done: false,
      }, 'morning');
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
      expect(await save).toBe(false);
      expect(trackUsage).not.toHaveBeenCalled();

      commit();
      await vi.advanceTimersByTimeAsync(1);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(1);
      expect(trackUsage.mock.calls).toEqual([['ritual_added', { window: 'morning', tier: 'should', source: 'custom' }]]);
      consoleError.mockRestore();
    });

    describe('a write that gives up and then commits late is reported as saved (Sentry on #1390)', () => {
      const one = (id: string, tier: 'must' | 'should') => ({ id, n: id, sub: '', t: '', tier, done: false });
      afterEach(() => vi.restoreAllMocks());
      const hang = () => {
        let commit: () => void = () => {};
        const pending = new Promise<void>((resolve) => { commit = resolve; });
        return { pending, commit: () => commit() };
      };

      beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

      it('reports a late edit and its move', async () => {
        const write = hang();
        vi.mocked(setDoc).mockImplementationOnce(() => write.pending);
        useRitualStore.setState({ uid: 'test-uid', rituals: { morning: [one('late-edit', 'must')], afternoon: [], evening: [] } });
        trackUsage.mockClear();
        const save = useRitualStore.getState().updateRitual('late-edit', { tier: 'should' }, 'evening');
        await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
        expect(await save).toBe(false);
        expect(trackUsage).not.toHaveBeenCalled();
        write.commit();
        await vi.advanceTimersByTimeAsync(1);
        expect(trackUsage.mock.calls).toEqual([
          ['ritual_edited', { window: 'evening', tier: 'should' }],
          ['ritual_moved', { from_window: 'morning', to_window: 'evening' }],
        ]);
      });

      it('reports a late delete', async () => {
        const write = hang();
        vi.mocked(deleteDoc).mockImplementationOnce(() => write.pending);
        useRitualStore.setState({ uid: 'test-uid', rituals: { morning: [one('late-delete', 'must')], afternoon: [], evening: [] } });
        trackUsage.mockClear();
        const deletion = useRitualStore.getState().deleteRitual('late-delete');
        await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
        expect(await deletion).toBe(false);
        expect(trackUsage).not.toHaveBeenCalled();
        write.commit();
        await vi.advanceTimersByTimeAsync(1);
        expect(useRitualStore.getState().rituals.morning).toHaveLength(0);
        expect(trackUsage.mock.calls).toEqual([['ritual_deleted', { window: 'morning', tier: 'must' }]]);
      });

      it('reports a late postpone', async () => {
        const write = hang();
        batchCommit.mockImplementationOnce(() => write.pending);
        useRitualStore.setState({
          uid: 'test-uid',
          timeSegment: 'morning',
          rituals: { morning: [one('late-a', 'must'), one('late-b', 'must')], afternoon: [], evening: [] },
        });
        trackUsage.mockClear();
        const move = useRitualStore.getState().postponeRitual('late-a');
        await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
        expect(await move).toBe(false);
        expect(trackUsage).not.toHaveBeenCalled();
        write.commit();
        await vi.advanceTimersByTimeAsync(1);
        expect(trackUsage.mock.calls).toEqual([['ritual_postponed', { window: 'morning', tier: 'must' }]]);
      });
    });

    it('gives up on a delete that never settles and restores the ritual', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(deleteDoc).mockImplementationOnce(() => new Promise(() => {}));
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: {
          morning: [{ id: 'hung-delete', n: 'Keep me', sub: '', t: '08:00', tier: 'must', done: false }],
          afternoon: [],
          evening: [],
        },
      });

      // A never-settling delete keeps its queue key until the write finishes.
      // Use an id later tests do not reuse, or they wait behind this one.
      const deletion = useRitualStore.getState().deleteRitual('hung-delete');
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);

      expect(await deletion).toBe(false);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(1);
      consoleError.mockRestore();
    });

    it('still succeeds when the write settles before the deadline', async () => {
      useRitualStore.setState({
        uid: 'test-uid',
        rituals: { morning: [], afternoon: [], evening: [] },
      });

      const save = useRitualStore.getState().addRitual({
        n: 'Online', sub: '', t: '08:00', tier: 'must', done: false,
      }, 'morning');
      await vi.advanceTimersByTimeAsync(1);

      expect(await save).toBe(true);
      expect(useRitualStore.getState().rituals.morning).toHaveLength(1);
      expect(useRitualStore.getState().addsInFlight).toBe(0);
    });
  });

  // The app can sit open across local midnight. `done` is per-day state, so
  // yesterday's flags must not be written into today's completion doc.
  describe('day rollover', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('clears yesterday\'s done flags before recording a toggle made after midnight', () => {
      vi.setSystemTime(new Date(2026, 0, 1, 23, 59));
      useRitualStore.setState({
        uid: 'test-uid',
        completionsDay: getTodayId(),
        todayCompleted: { morning: ['a'], afternoon: [], evening: [] },
        rituals: {
          morning: [
            { id: 'a', n: 'Done yesterday', sub: '', t: '08:00', tier: 'must', done: true },
            { id: 'b', n: 'Fresh', sub: '', t: '09:00', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      vi.setSystemTime(new Date(2026, 0, 2, 0, 1));
      useRitualStore.getState().toggleRitual('b');

      const { rituals, todayCompleted, completionsDay } = useRitualStore.getState();
      expect(rituals.morning[0].done).toBe(false);
      expect(rituals.morning[1].done).toBe(true);
      expect(todayCompleted.morning).toEqual(['b']);
      expect(completionsDay).toBe(getTodayId());
    });

    it('leaves state untouched when the day has not changed', () => {
      vi.setSystemTime(new Date(2026, 0, 1, 10, 0));
      useRitualStore.setState({
        uid: 'test-uid',
        completionsDay: getTodayId(),
        todayCompleted: { morning: ['a'], afternoon: [], evening: [] },
        rituals: {
          morning: [
            { id: 'a', n: 'Done today', sub: '', t: '08:00', tier: 'must', done: true },
            { id: 'b', n: 'Fresh', sub: '', t: '09:00', tier: 'should', done: false },
          ],
          afternoon: [],
          evening: [],
        },
      });

      useRitualStore.getState().toggleRitual('b');

      const { rituals } = useRitualStore.getState();
      expect(rituals.morning[0].done).toBe(true);
      expect(rituals.morning[1].done).toBe(true);
    });

    it('rolloverIfNewDay reports whether it rolled the day over', () => {
      vi.setSystemTime(new Date(2026, 0, 1, 23, 59));
      useRitualStore.setState({ completionsDay: getTodayId() });

      expect(useRitualStore.getState().rolloverIfNewDay()).toBe(false);

      vi.setSystemTime(new Date(2026, 0, 2, 0, 1));
      expect(useRitualStore.getState().rolloverIfNewDay()).toBe(true);
      expect(useRitualStore.getState().rolloverIfNewDay()).toBe(false);
    });

    it('does nothing before completions have ever been loaded', () => {
      useRitualStore.setState({ completionsDay: null });
      expect(useRitualStore.getState().rolloverIfNewDay()).toBe(false);
    });

    // recordCompletionChange is the single write path for per-day state, and
    // deleteRitual and updateRitual reach it without going through toggleRitual.
    // The guard has to live there.
    it('does not carry yesterday\'s completions into today via deleteRitual', async () => {
      vi.setSystemTime(new Date(2026, 0, 1, 23, 59));
      useRitualStore.setState({
        uid: 'test-uid',
        completionsDay: getTodayId(),
        todayCompleted: { morning: ['a', 'b'], afternoon: [], evening: [] },
        rituals: {
          morning: [
            { id: 'a', n: 'Done yesterday', sub: '', t: '08:00', tier: 'must', done: true },
            { id: 'b', n: 'Also yesterday', sub: '', t: '09:00', tier: 'must', done: true },
          ],
          afternoon: [],
          evening: [],
        },
      });

      vi.setSystemTime(new Date(2026, 0, 2, 0, 2));
      await useRitualStore.getState().deleteRitual('a');

      // 'b' carried done:true from yesterday; today's doc must not record it.
      expect(useRitualStore.getState().todayCompleted.morning).toEqual([]);
      expect(useRitualStore.getState().completions[getTodayId()]).toBeUndefined();
      expect(useRitualStore.getState().rituals.morning[0].done).toBe(false);
    });

    it('a tap retried after midnight (the retry-banner path) is written to the day it was made', async () => {
      vi.setSystemTime(new Date(2026, 0, 1, 23, 59));
      useRitualStore.setState({
        uid: 'test-uid',
        completionsDay: getTodayId(),
        completionSyncError: null,
        completionOps: [],
        todayCompleted: { morning: [], afternoon: [], evening: [] },
        rituals: {
          morning: [{ id: 'a', n: 'Late', sub: '', t: '08:00', tier: 'must', done: false }],
          afternoon: [],
          evening: [],
        },
      });
      vi.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
      useRitualStore.getState().toggleRitual('a');
      await vi.waitFor(() => expect(useRitualStore.getState().completionSyncError).toBe('morning'));

      vi.setSystemTime(new Date(2026, 0, 2, 0, 5));
      vi.mocked(setDoc).mockClear();
      await useRitualStore.getState().retryCompletions();

      expect(vi.mocked(setDoc).mock.calls[0][1]).toMatchObject({ dateId: '2026-01-01', completedIds: { union: ['a'] } });
      expect(useRitualStore.getState().completionSyncError).toBeNull();
    });
  });
});

describe('usage events from the library (goodparts-1fnw, decision 035)', () => {
  const ritual = (id: string, tier: 'must' | 'should' | 'could' | 'wont', n = 'Stretch for ten minutes') => (
    { id, n, sub: '', t: '08:00', tier, done: false }
  );

  beforeEach(() => {
    useRitualStore.setState({
      uid: 'test-uid',
      isLoading: false,
      rituals: { morning: [ritual('a', 'must'), ritual('b', 'must')], afternoon: [], evening: [] },
      timeSegment: 'morning',
      activePackId: 'slow',
      isSwitching: false,
      error: null,
      todayCompleted: { morning: [], afternoon: [], evening: [] },
      completionOps: [],
    });
    vi.clearAllMocks();
    batchCommit.mockResolvedValue(undefined);
  });

  const sent = () => trackUsage.mock.calls;

  it('reports a saved add with its part of the day, tier and source, never the name', async () => {
    expect(await useRitualStore.getState().addRitual({ n: 'Call my sister', sub: '', t: '20:00', tier: 'could', done: false }, 'evening'))
      .toBe(true);
    expect(sent()).toEqual([['ritual_added', { window: 'evening', tier: 'could', source: 'custom' }]]);
  });

  it('reports nothing for an add that did not save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(setDoc).mockRejectedValueOnce(new Error('write failed'));
    expect(await useRitualStore.getState().addRitual({ n: 'Unsaved', sub: '', t: '', tier: 'must', done: false })).toBe(false);
    expect(sent()).toEqual([]);
  });

  it('reports a saved edit, and a move when the part of the day changed', async () => {
    expect(await useRitualStore.getState().updateRitual('a', { n: 'Renamed', tier: 'should' })).toBe(true);
    expect(sent()).toEqual([['ritual_edited', { window: 'morning', tier: 'should' }]]);

    trackUsage.mockClear();
    expect(await useRitualStore.getState().updateRitual('a', { t: '20:00' }, 'evening')).toBe(true);
    expect(sent()).toEqual([
      ['ritual_edited', { window: 'evening', tier: 'should' }],
      ['ritual_moved', { from_window: 'morning', to_window: 'evening' }],
    ]);
  });

  it('reports nothing for an edit that did not save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(setDoc).mockRejectedValueOnce(new Error('write failed'));
    expect(await useRitualStore.getState().updateRitual('a', { n: 'Unsaved' }, 'evening')).toBe(false);
    expect(sent()).toEqual([]);
  });

  it('reports a saved delete with the part of the day and tier it left', async () => {
    expect(await useRitualStore.getState().deleteRitual('b')).toBe(true);
    expect(sent()).toEqual([['ritual_deleted', { window: 'morning', tier: 'must' }]]);
  });

  it('reports nothing for a delete that did not save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(deleteDoc).mockRejectedValueOnce(new Error('write failed'));
    expect(await useRitualStore.getState().deleteRitual('b')).toBe(false);
    expect(sent()).toEqual([]);
  });

  it('reports a postpone once the new order saved, and nothing when nothing moved or the write failed', async () => {
    expect(await useRitualStore.getState().postponeRitual('a')).toBe(true);
    expect(sent()).toEqual([['ritual_postponed', { window: 'morning', tier: 'must' }]]);

    trackUsage.mockClear();
    useRitualStore.setState({ rituals: { morning: [ritual('a', 'must'), ritual('c', 'should')], afternoon: [], evening: [] } });
    expect(await useRitualStore.getState().postponeRitual('a')).toBe(true);
    expect(sent()).toEqual([]);

    vi.spyOn(console, 'error').mockImplementation(() => {});
    useRitualStore.setState({ rituals: { morning: [ritual('a', 'must'), ritual('b', 'must')], afternoon: [], evening: [] } });
    batchCommit.mockRejectedValueOnce(new Error('offline'));
    expect(await useRitualStore.getState().postponeRitual('a')).toBe(false);
    expect(sent()).toEqual([]);
  });
});
