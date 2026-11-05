import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// SIM-241: one reminder switch per part of the day in Settings.
const h = vi.hoisted(() => ({
  reschedule: vi.fn(async (..._a: unknown[]) => {}),
  getEnabled: vi.fn(async (..._a: unknown[]) => true),
  getWindows: vi.fn(async (..._a: unknown[]) => ({ morning: true, afternoon: true, evening: true })),
  setWindows: vi.fn(async (..._a: unknown[]) => true),
  alert: vi.fn((..._a: unknown[]) => {}),
  report: vi.fn((..._a: unknown[]) => {}),
  isPro: true,
  track: vi.fn(),
}));
vi.mock('../analytics/analytics', () => ({ track: h.track }));

vi.mock('react-native', () => ({ Alert: { alert: (...a: unknown[]) => h.alert(...a) } }));
vi.mock('./scheduler', () => ({
  rescheduleWindowReminders: (...a: unknown[]) => h.reschedule(...a),
  filterUnlockedWindows: (enabled: Record<string, boolean>, isPro: boolean) =>
    (isPro ? { ...enabled } : { ...enabled, afternoon: false, evening: false }),
}));
vi.mock('./prefs', () => ({
  getNotificationsEnabled: (...a: unknown[]) => h.getEnabled(...a),
  getEnabledWindows: (...a: unknown[]) => h.getWindows(...a),
  setEnabledWindows: (...a: unknown[]) => h.setWindows(...a),
}));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: h.isPro }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: (...a: unknown[]) => h.report(...a) }));
vi.mock('../config/windowAccess', () => ({
  isWindowUnlocked: (window: string, isPro: boolean) => window === 'morning' || isPro,
}));

import { useWindowReminders } from './useWindowReminders';

const ALL_ON = { morning: true, afternoon: true, evening: true };

beforeEach(() => {
  vi.clearAllMocks();
  h.isPro = true;
  h.getEnabled.mockResolvedValue(true);
  h.getWindows.mockResolvedValue({ ...ALL_ON });
  h.reschedule.mockResolvedValue(undefined);
  h.setWindows.mockResolvedValue(true);
});

async function mounted() {
  const hook = renderHook(() => useWindowReminders());
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  return hook;
}

describe('useWindowReminders', () => {
  it('reports a switch that took with its part of the day, and nothing for one that failed (goodparts-1fnw)', async () => {
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));
    expect(h.track.mock.calls).toEqual([['reminders_changed', { enabled: false, window: 'evening' }]]);

    h.track.mockClear();
    h.setWindows.mockResolvedValue(false);
    await act(() => result.current.toggleWindow('afternoon'));
    expect(h.track).not.toHaveBeenCalled();
  });

  it('reflects the saved windows and which ones are unlocked', async () => {
    h.isPro = false;
    const { result } = await mounted();
    expect(result.current.unlocked).toEqual({ morning: true, afternoon: false, evening: false });
  });

  it('turning a window off saves it and reschedules without it', async () => {
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));

    const expected = { morning: true, afternoon: true, evening: false };
    expect(result.current.enabled).toEqual(expected);
    expect(h.setWindows).toHaveBeenCalledWith(expected);
    expect(h.reschedule).toHaveBeenCalledWith(expected);
  });

  it('turning it back on reschedules it', async () => {
    h.getWindows.mockResolvedValue({ morning: true, afternoon: true, evening: false });
    const { result } = renderHook(() => useWindowReminders());
    await waitFor(() => expect(result.current.enabled.evening).toBe(false));
    await act(() => result.current.toggleWindow('evening'));
    expect(h.reschedule).toHaveBeenLastCalledWith(ALL_ON);
  });

  it('a locked window does nothing', async () => {
    h.isPro = false;
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('afternoon'));
    expect(h.setWindows).not.toHaveBeenCalled();
    expect(h.reschedule).not.toHaveBeenCalled();
    expect(result.current.enabled).toEqual(ALL_ON);
  });

  it('only schedules unlocked windows', async () => {
    h.isPro = false;
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('morning'));
    expect(h.reschedule).toHaveBeenCalledWith({ morning: false, afternoon: false, evening: false });
  });

  it('saves without scheduling while gentle nudges are off', async () => {
    h.getEnabled.mockResolvedValue(false);
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));
    expect(h.setWindows).toHaveBeenCalledWith({ morning: true, afternoon: true, evening: false });
    expect(h.reschedule).not.toHaveBeenCalled();
  });

  it('a tap before the saved set has loaded does nothing, so it cannot save the placeholder set', async () => {
    let load!: (saved: typeof ALL_ON) => void;
    h.getWindows.mockReturnValueOnce(new Promise((resolve) => { load = resolve; }));
    const { result } = renderHook(() => useWindowReminders());
    expect(result.current.loaded).toBe(false);

    await act(() => result.current.toggleWindow('morning'));
    expect(h.setWindows).not.toHaveBeenCalled();

    await act(async () => load({ morning: true, afternoon: false, evening: true }));
    expect(result.current.loaded).toBe(true);
    await act(() => result.current.toggleWindow('morning'));
    expect(h.setWindows).toHaveBeenCalledWith({ morning: false, afternoon: false, evening: true });
  });

  it('puts the switch back, and the previous reminders, when rescheduling fails', async () => {
    h.reschedule.mockRejectedValueOnce(new Error('add failed'));
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));
    expect(result.current.enabled).toEqual(ALL_ON);
    expect(h.setWindows).toHaveBeenLastCalledWith(ALL_ON);
    expect(h.reschedule.mock.calls).toEqual([[{ morning: true, afternoon: true, evening: false }], [ALL_ON]]);
    expect(h.alert).toHaveBeenCalledWith('Couldn’t update reminders', 'Please try again.');
    expect(h.report).not.toHaveBeenCalled();
  });

  it('reports a schedule it could not put back, and claims nothing was restored', async () => {
    h.reschedule.mockRejectedValue(new Error('add failed'));
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));
    expect(h.reschedule).toHaveBeenCalledTimes(2);
    expect(h.report).toHaveBeenCalledWith('Reminder schedule not restored', expect.any(Error), { isPro: true });
    expect(h.alert).toHaveBeenCalledWith('Couldn’t update reminders', 'Please try again.');
  });

  it('puts the switch back and says so when the set cannot be saved', async () => {
    h.setWindows.mockResolvedValueOnce(false);
    const { result } = await mounted();
    await act(() => result.current.toggleWindow('evening'));
    expect(result.current.enabled).toEqual(ALL_ON);
    expect(h.reschedule).not.toHaveBeenCalled();
    expect(h.setWindows).toHaveBeenLastCalledWith(ALL_ON);
    expect(h.alert).toHaveBeenCalled();
  });
});
