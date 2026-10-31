import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// SIM-252: the reminder paths #1096 left outside withReminderLock, against the real lock and
// scheduler. The phone's schedule is modelled as in reminderControls.test.ts: cancel empties it,
// each add appends one daily trigger hour. Each test fails with its guard removed.
const h = vi.hoisted(() => ({
  os: [] as number[],
  isPro: true,
  cancel: vi.fn(async (..._a: unknown[]) => {}),
  schedule: vi.fn(async (..._a: unknown[]) => {}),
  request: vi.fn(async (..._a: unknown[]) => ({ granted: true })),
  granted: true,
  prefs: { nudges: true, windows: { morning: true, afternoon: true, evening: true } },
  windowSaves: 0,
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Alert: { alert: vi.fn() },
  // useNudgesToggle watches the foreground for a return from device settings (goodparts-n8y).
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: async () => ({ granted: h.granted, canAskAgain: true }),
  requestPermissionsAsync: (...a: unknown[]) => h.request(...a),
  cancelAllScheduledNotificationsAsync: (...a: unknown[]) => h.cancel(...a),
  scheduleNotificationAsync: (...a: unknown[]) => h.schedule(...a),
  setNotificationChannelAsync: vi.fn(),
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  AndroidImportance: { DEFAULT: 3 },
}));
vi.mock('./prefs', () => ({
  ALL_WINDOWS_ON: { morning: true, afternoon: true, evening: true },
  getNotificationsEnabled: async () => h.prefs.nudges,
  setNotificationsEnabled: async (value: boolean) => { h.prefs.nudges = value; },
  getEnabledWindows: async () => ({ ...h.prefs.windows }),
  setEnabledWindows: async (windows: typeof h.prefs.windows) => {
    h.windowSaves += 1;
    h.prefs.windows = { ...windows };
    return true;
  },
}));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: vi.fn() }));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: h.isPro }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));

import { WINDOW_START, filterUnlockedWindows } from './scheduler';
import { enableOnboardingReminders } from './onboardingReminders';
import { withReminderLock } from './reminderLock';
import { useNudgesToggle } from './useNudgesToggle';
import { useReminderSync } from './useReminderSync';
import { useWindowReminders } from './useWindowReminders';

const { morning, afternoon, evening } = { morning: WINDOW_START.morning.hour, afternoon: WINDOW_START.afternoon.hour, evening: WINDOW_START.evening.hour };
type Trigger = { trigger: { hour: number } };
const scheduled = () => [...h.os].sort((a, b) => a - b);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  h.isPro = true;
  h.granted = true;
  h.windowSaves = 0;
  h.prefs = { nudges: true, windows: { morning: true, afternoon: true, evening: true } };
  h.os = [morning, afternoon, evening];
  h.cancel.mockImplementation(async () => { h.os = []; });
  h.schedule.mockImplementation(async (request: unknown) => { h.os.push((request as Trigger).trigger.hour); });
  h.request.mockImplementation(async () => ({ granted: true }));
});

/** Resolves once this test holds the reminder lock, with the function that lets it go. */
async function holdLock(): Promise<() => void> {
  let release!: () => void;
  await new Promise<void>((held) => {
    void withReminderLock(() => new Promise<void>((resolve) => { release = resolve; held(); }));
  });
  return () => release();
}

describe('reminder lock gaps (SIM-252)', () => {
  it('onboarding: a sync for a Pro entitlement that lands during the permission prompt still widens the schedule', async () => {
    // A Pro person reinstalls: RevenueCat has not answered, so onboarding offers the free window.
    h.prefs.nudges = false;
    h.os = [];
    h.granted = false;
    let answer!: (granted: boolean) => void;
    h.request.mockImplementationOnce(() => new Promise((resolve) => { answer = (granted) => resolve({ granted }); }));

    const enabling = enableOnboardingReminders(filterUnlockedWindows({ morning: true, afternoon: true, evening: true }, false, true));
    await waitFor(() => expect(h.request).toHaveBeenCalled());
    // RevenueCat answers Pro while the prompt is open; the entitlement sync starts.
    h.isPro = true;
    renderHook(() => useReminderSync());
    await act(async () => { await tick(); });

    await act(async () => {
      answer(true);
      await enabling;
      await tick();
    });

    expect(h.prefs.nudges).toBe(true);
    expect(scheduled()).toEqual([morning, afternoon, evening]);
  });

  it('remount: a You tab re-entered while a switch change waits shows the changed set', async () => {
    const first = renderHook(() => useWindowReminders());
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    const release = await holdLock();

    let tap!: Promise<void>;
    act(() => { tap = first.result.current.toggleWindow('evening'); });
    first.unmount();
    const second = renderHook(() => useWindowReminders());
    await act(async () => {
      release();
      await tap;
      await tick();
    });

    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(second.result.current.enabled.evening).toBe(false);
  });

  it('a double tap on one switch makes one change', async () => {
    const { result } = renderHook(() => useWindowReminders());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    const toggle = result.current.toggleWindow;
    await act(() => Promise.all([toggle('evening'), toggle('evening')]).then(() => {}));

    expect(h.windowSaves).toBe(1);
    expect(h.cancel).toHaveBeenCalledTimes(1);
    expect(h.prefs.windows.evening).toBe(false);
    expect(scheduled()).toEqual([morning, afternoon]);
  });

  it('a window tap while gentle nudges are turning on is scheduled after them', async () => {
    h.prefs.nudges = false;
    h.os = [];
    const { result } = renderHook(() => ({ nudges: useNudgesToggle(), windows: useWindowReminders() }));
    await waitFor(() => expect(result.current.windows.loaded).toBe(true));
    let finishCancel!: () => void;
    h.cancel.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finishCancel = () => { h.os = []; resolve(); };
    }));

    await act(async () => {
      // Nudges read the windows (all on), then cancel before adding; the tap lands in between.
      const on = result.current.nudges.toggleNudges();
      await waitFor(() => expect(finishCancel).toBeDefined());
      const tap = result.current.windows.toggleWindow('evening');
      await tick();
      finishCancel();
      await Promise.all([on, tap]);
    });

    expect(h.prefs.nudges).toBe(true);
    expect(h.prefs.windows.evening).toBe(false);
    expect(scheduled()).toEqual([morning, afternoon]);
  });
});
