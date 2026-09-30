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
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { useRitualStore } from '../store/ritualStore';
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
