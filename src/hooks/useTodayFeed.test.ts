import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../backend/auth', () => ({ ensureAuth: vi.fn() }));
vi.mock('../backend/reads', () => ({ loadCompletions: vi.fn(), loadRituals: vi.fn() }));
vi.mock('../backend/writes', () => ({
  writeCompletion: vi.fn(),
  writeRitual: vi.fn(),
  writeRitualOrder: vi.fn(),
  deleteRitual: vi.fn(),
}));
vi.mock('../backend/switchPack', () => ({ switchToPack: vi.fn() }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: vi.fn() }));
const track = vi.hoisted(() => vi.fn());
vi.mock('../analytics/analytics', () => ({ track }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { getTodayId, useRitualStore } from '../store/ritualStore';
import { shiftDateId } from '../utils/statsUtils';
import { useTodayFeed } from './useTodayFeed';

// SIM-203: a whole-store subscription re-rendered the Today feed on every set(),
// including state it never reads.
describe('useTodayFeed store subscription', () => {
  it('does not re-render when store state it does not read changes', () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useTodayFeed();
    });
    const before = renders;

    act(() => {
      useRitualStore.setState({ completionSyncError: 'morning' });
    });
    act(() => {
      useRitualStore.setState({ isSwitching: true });
    });
    act(() => {
      useRitualStore.setState({ uid: 'someone-else' });
    });

    expect(renders).toBe(before);
  });

  it('re-renders when the time segment it shows changes', () => {
    const { result } = renderHook(() => useTodayFeed());

    act(() => {
      result.current.setTimeSegment('evening');
    });

    expect(result.current.timeSegment).toBe('evening');
  });
});

// SIM-188: after a gap, the hero greets and focuses the first open Must.
describe('useTodayFeed welcome back', () => {
  const ritual = (id: string, tier: 'must' | 'should', done = false) =>
    ({ id, n: id, sub: '', t: '07:00', tier, done });
  const seed = (completions: Record<string, 'kept'>) => useRitualStore.setState({
    uid: null,
    timeSegment: 'morning',
    completions,
    rituals: {
      morning: [ritual('s1', 'should'), ritual('m1', 'must')],
      afternoon: [],
      evening: [],
    },
  });

  it('greets after a gap, focuses the Must, and Begin checks that Must', () => {
    seed({ [shiftDateId(getTodayId(), -5)]: 'kept' });
    const { result } = renderHook(() => useTodayFeed());

    expect(result.current.welcomeBack).toBe(true);
    expect(result.current.focus?.id).toBe('m1');

    act(() => result.current.handleBegin());

    const morning = useRitualStore.getState().rituals.morning;
    expect(morning.find((r) => r.id === 'm1')?.done).toBe(true);
    expect(morning.find((r) => r.id === 's1')?.done).toBe(false);
  });

  it('is off for a recent kept day and focuses the normal next ritual', () => {
    seed({ [shiftDateId(getTodayId(), -1)]: 'kept' });
    const { result } = renderHook(() => useTodayFeed());

    expect(result.current.welcomeBack).toBe(false);
    // Next follows tier order (SIM-238), so the normal hero also leads with the Must.
    expect(result.current.focus?.id).toBe(result.current.next?.id);
    expect(result.current.focus?.id).toBe('m1');
  });

  it('is off for someone with no history', () => {
    seed({});
    const { result } = renderHook(() => useTodayFeed());

    expect(result.current.welcomeBack).toBe(false);
  });
});

describe('the hero\'s Skip (goodparts-1fnw)', () => {
  it('reports the skip with the part of the day and tier, never the ritual', async () => {
    useRitualStore.setState({
      uid: null,
      timeSegment: 'evening',
      rituals: {
        morning: [],
        afternoon: [],
        evening: [{ id: 'e1', n: 'Call my sister', sub: '', t: '', tier: 'should', done: false }],
      },
      completions: {},
    });
    track.mockClear();
    const { result } = renderHook(() => useTodayFeed());
    await act(async () => { await result.current.handleSkip(); });
    expect(track.mock.calls[0]).toEqual(['ritual_skipped', { window: 'evening', tier: 'should' }]);
  });
});
