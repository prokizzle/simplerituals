import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Ritual, TimeOfDay } from '../data/rituals';

type StoreState = { rituals: Record<TimeOfDay, Ritual[]>; completionsDay: string | null };
type RevenueCatState = { isPro: boolean; customerInfo: object | null };

const { track, store, revenueCat } = vi.hoisted(() => {
  const makeStore = <T,>(initial: T) => {
    let state = initial;
    let listeners: Array<() => void> = [];
    return {
      get: () => state,
      set: (next: T) => {
        state = next;
        for (const listener of listeners) listener();
      },
      subscribe: (listener: () => void) => {
        listeners = [...listeners, listener];
        return () => {
          listeners = listeners.filter((candidate) => candidate !== listener);
        };
      },
    };
  };
  return {
    track: vi.fn(),
    store: makeStore<unknown>(null),
    revenueCat: makeStore<unknown>(null),
  };
});

vi.mock('./analytics', () => ({ track }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('../store/ritualStore', async () => {
  const React = await import('react');
  return {
    useRitualStore: (selector: (state: unknown) => unknown) =>
      selector(React.useSyncExternalStore(store.subscribe, store.get)),
  };
});
vi.mock('../revenuecat/provider', async () => {
  const React = await import('react');
  return { useRevenueCat: () => React.useSyncExternalStore(revenueCat.subscribe, revenueCat.get) };
});

import { useTodayTelemetry } from './useTodayTelemetry';

const ritual = (id: string, done: boolean): Ritual => ({ id, n: `Ritual ${id}`, sub: '', t: '', tier: 'must', done });
const day = (done: boolean, completionsDay = '2026-11-01', extra: Ritual[] = []): StoreState => ({
  rituals: { morning: [ritual('a', done), ...extra], afternoon: [], evening: [] },
  completionsDay,
});
const parked = (id: string): Ritual => ({ ...ritual(id, false), tier: 'wont' });
const ENTITLED: RevenueCatState = { isPro: true, customerInfo: {} };
const FREE: RevenueCatState = { isPro: false, customerInfo: {} };
const LOADING: RevenueCatState = { isPro: false, customerInfo: null };

describe('Today telemetry', () => {
  beforeEach(() => {
    track.mockClear();
    store.set(day(false));
    revenueCat.set(FREE);
  });

  it('reports a locked part of the day each time it is shown', () => {
    const { rerender } = renderHook(
      ({ window, unlocked }: { window: TimeOfDay; unlocked: boolean }) => useTodayTelemetry(window, unlocked),
      { initialProps: { window: 'afternoon', unlocked: false } },
    );
    rerender({ window: 'morning', unlocked: true });
    rerender({ window: 'evening', unlocked: false });
    expect(track.mock.calls).toEqual([
      ['locked_window_seen', { window: 'afternoon' }],
      ['locked_window_seen', { window: 'evening' }],
    ]);
  });

  it('sends nothing until RevenueCat knows the entitlement', () => {
    revenueCat.set(LOADING);
    // TodayTab derives `unlocked` from the same render's entitlement.
    renderHook(() => useTodayTelemetry('afternoon', (revenueCat.get() as RevenueCatState).isPro));
    act(() => store.set(day(true)));
    expect(track).not.toHaveBeenCalled();

    // A Pro user: once known, the afternoon is open and the already-complete day is the baseline.
    act(() => revenueCat.set(ENTITLED));
    expect(track).not.toHaveBeenCalled();
  });

  it('reports the day turning complete, once', () => {
    renderHook(() => useTodayTelemetry('morning', true));
    act(() => store.set(day(true)));
    act(() => store.set(day(true)));
    expect(track.mock.calls).toEqual([['day_completed']]);
  });

  it('sends nothing for a day that was already complete when the screen opened', () => {
    store.set(day(true));
    renderHook(() => useTodayTelemetry('morning', true));
    expect(track).not.toHaveBeenCalled();
  });

  it('reports again after a new day starts incomplete', () => {
    renderHook(() => useTodayTelemetry('morning', true));
    act(() => store.set(day(true)));
    act(() => store.set(day(false, '2026-11-02')));
    act(() => store.set(day(true, '2026-11-02')));
    expect(track.mock.calls).toEqual([['day_completed'], ['day_completed']]);
  });

  it('reports a day completed by the toggle that also rolled over midnight', () => {
    store.set(day(true, '2026-11-01'));
    renderHook(() => useTodayTelemetry('morning', true));
    act(() => store.set(day(true, '2026-11-02')));
    expect(track.mock.calls).toEqual([['day_completed']]);
  });

  it('sends nothing when deleting or parking the last unfinished ritual clears the day', () => {
    store.set(day(true, '2026-11-01', [ritual('b', false)]));
    renderHook(() => useTodayTelemetry('morning', true));
    act(() => store.set(day(true, '2026-11-01', [parked('b')])));
    act(() => store.set(day(false, '2026-11-01', [parked('b')])));
    act(() => store.set(day(false)));
    expect(track).not.toHaveBeenCalled();
  });
});
