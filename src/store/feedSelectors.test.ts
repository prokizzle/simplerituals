import { describe, it, expect } from 'vitest';
import { selectTodayFeedData } from './feedSelectors';
import type { RitualState } from './ritualStore';
import { RITUALS_INITIAL } from '../data/rituals';

const baseState = {
  uid: null,
  isAuthenticated: false,
  isLoading: false,
  rituals: RITUALS_INITIAL,
  completions: {},
  todayCompleted: { morning: [], afternoon: [], evening: [] },
  completionOps: [],
  timeSegment: 'morning' as const,
  activePackId: 'slow',
  completionSyncError: null,
  isSwitching: false,
  addsInFlight: 0,
  completionsDay: null,
  error: null,
  initialize: async () => {},
  setTimeSegment: () => {},
  switchToPack: async () => true,
  rolloverIfNewDay: () => false,
  toggleRitual: () => {},
  postponeRitual: async () => true,
  addRitual: async () => true,
  updateRitual: async () => true,
  deleteRitual: async () => true,
  loadRituals: async () => {},
  loadCompletions: async () => {},
  syncRitual: async () => true,
  retryCompletions: async () => {},
} satisfies RitualState;

describe('selectTodayFeedData', () => {
  it('returns correct derived data for morning', () => {
    const result = selectTodayFeedData(baseState);
    expect(result.list).toBe(RITUALS_INITIAL.morning);
    expect(result.doneCount).toBe(0);
    expect(result.totalCount).toBeGreaterThan(0);
  });

  it('returns result for correct timeSegment', () => {
    const state = { ...baseState, timeSegment: 'evening' as const };
    const result = selectTodayFeedData(state);
    expect(result.list).toBe(RITUALS_INITIAL.evening);
  });

  it('memoizes the result reference when inputs are unchanged', () => {
    const a = selectTodayFeedData(baseState);
    const b = selectTodayFeedData(baseState);
    expect(a).toBe(b);
  });

  it('recomputes when timeSegment changes', () => {
    const a = selectTodayFeedData(baseState);
    const b = selectTodayFeedData({ ...baseState, timeSegment: 'evening' });
    expect(a).not.toBe(b);
    expect(a.list).not.toBe(b.list);
  });

  it('next is first undone non-wont ritual', () => {
    const { next } = selectTodayFeedData(baseState);
    if (next) {
      expect(next.done).toBe(false);
      expect(next.tier).not.toBe('wont');
    }
  });

  it('afterNext is different from next', () => {
    const { next, afterNext } = selectTodayFeedData(baseState);
    if (next && afterNext) {
      expect(afterNext.id).not.toBe(next.id);
    }
  });

  it('next, afterNext and the grouped list share one order (SIM-238)', () => {
    const morning = [
      { id: 's', n: 'S', sub: '', t: '', tier: 'should' as const, done: false },
      { id: 'c', n: 'C', sub: '', t: '', tier: 'could' as const, done: false },
      { id: 'm1', n: 'M1', sub: '', t: '', tier: 'must' as const, done: false },
      { id: 'm2', n: 'M2', sub: '', t: '', tier: 'must' as const, done: false },
    ];
    const state = { ...baseState, rituals: { ...RITUALS_INITIAL, morning } };
    const { next, afterNext, grouped } = selectTodayFeedData(state);
    expect(next?.id).toBe('m1');
    expect(afterNext?.id).toBe('m2');
    expect(grouped.must?.map((x) => x.id)).toEqual(['m1', 'm2']);
  });
});
