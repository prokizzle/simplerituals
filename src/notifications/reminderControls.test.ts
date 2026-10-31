import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// SIM-241 (#1096): the two Settings reminder controls against the real scheduler. The phone's
// schedule is modelled here: cancel empties it, each add appends one daily trigger hour.
const h = vi.hoisted(() => ({
  os: [] as number[],
  cancel: vi.fn(async (..._a: unknown[]) => {}),
  schedule: vi.fn(async (..._a: unknown[]) => {}),
  prefs: { nudges: true, windows: { morning: true, afternoon: true, evening: true } },
  alert: vi.fn((..._a: unknown[]) => {}),
  report: vi.fn((..._a: unknown[]) => {}),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Alert: { alert: (...a: unknown[]) => h.alert(...a) },
  // useNudgesToggle watches the foreground for a return from device settings (goodparts-n8y).
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: async () => ({ granted: true }),
  requestPermissionsAsync: async () => ({ granted: true }),
  cancelAllScheduledNotificationsAsync: (...a: unknown[]) => h.cancel(...a),
  scheduleNotificationAsync: (...a: unknown[]) => h.schedule(...a),
  setNotificationChannelAsync: vi.fn(),
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  AndroidImportance: { DEFAULT: 3 },
}));
vi.mock('./prefs', () => ({
  getNotificationsEnabled: async () => h.prefs.nudges,
  setNotificationsEnabled: async (value: boolean) => { h.prefs.nudges = value; },
  getEnabledWindows: async () => ({ ...h.prefs.windows }),
  setEnabledWindows: async (windows: typeof h.prefs.windows) => { h.prefs.windows = { ...windows }; return true; },
}));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: (...a: unknown[]) => h.report(...a) }));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: true }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));

import { WINDOW_START } from './scheduler';
import { useNudgesToggle } from './useNudgesToggle';
import { useReminderSync } from './useReminderSync';
import { useWindowReminders } from './useWindowReminders';

const ALL_HOURS = [WINDOW_START.morning.hour, WINDOW_START.afternoon.hour, WINDOW_START.evening.hour];
type Trigger = { trigger: { hour: number } };

beforeEach(() => {
  vi.clearAllMocks();
  h.prefs = { nudges: true, windows: { morning: true, afternoon: true, evening: true } };
  h.os = [...ALL_HOURS];
  h.cancel.mockImplementation(async () => { h.os = []; });
  h.schedule.mockImplementation(async (request: unknown) => { h.os.push((request as Trigger).trigger.hour); });
});

async function controls() {
  const hook = renderHook(() => ({ nudges: useNudgesToggle(), windows: useWindowReminders() }));
  await waitFor(() => {
    expect(hook.result.current.nudges.nudges).toBe(true);
    expect(hook.result.current.windows.loaded).toBe(true);
  });
  return hook;
}

describe('reminder controls (SIM-241)', () => {
  it('a cancel that succeeds and an add that fails ends with the previous reminders back on the phone', async () => {
    // The first reschedule cancels, adds morning, then fails on afternoon.
    h.schedule.mockImplementationOnce(async (request: unknown) => { h.os.push((request as Trigger).trigger.hour); });
    h.schedule.mockRejectedValueOnce(new Error('add failed'));
    const { result } = await controls();

    await act(() => result.current.windows.toggleWindow('evening'));

    expect(h.os).toEqual(ALL_HOURS);
    expect(h.prefs.windows).toEqual({ morning: true, afternoon: true, evening: true });
    expect(result.current.windows.enabled.evening).toBe(true);
    expect(h.report).not.toHaveBeenCalled();
  });

  it('when the previous reminders cannot be put back either, it reports that instead of hiding it', async () => {
    const { result } = await controls();
    h.schedule.mockRejectedValue(new Error('add failed'));

    await act(() => result.current.windows.toggleWindow('evening'));

    expect(h.os).toEqual([]);
    expect(h.report).toHaveBeenCalledWith('Reminder schedule not restored', expect.any(Error), { isPro: true });
    expect(h.alert).toHaveBeenCalledWith('Couldn’t update reminders', 'Please try again.');
  });

  it('a window tap while gentle nudges are turning off leaves nudges off and nothing scheduled', async () => {
    const { result } = await controls();
    let finishCancel!: () => void;
    h.cancel.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finishCancel = () => { h.os = []; resolve(); };
    }));

    await act(async () => {
      const off = result.current.nudges.toggleNudges();
      const tap = result.current.windows.toggleWindow('evening');
      await waitFor(() => expect(finishCancel).toBeDefined());
      finishCancel();
      await Promise.all([off, tap]);
    });

    expect(result.current.nudges.nudges).toBe(false);
    expect(h.prefs.nudges).toBe(false);
    expect(h.os).toEqual([]);
    expect(h.prefs.windows.evening).toBe(false);
  });

  it('a launch or entitlement sync while gentle nudges are turning off schedules nothing', async () => {
    const { result } = await controls();
    let finishCancel!: () => void;
    h.cancel.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finishCancel = () => { h.os = []; resolve(); };
    }));

    let off!: Promise<void>;
    await act(async () => {
      off = result.current.nudges.toggleNudges();
      await waitFor(() => expect(finishCancel).toBeDefined());
    });
    // The sync starts while the cancel is still on the phone's queue and "off" is not yet saved.
    renderHook(() => useReminderSync());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    await act(async () => {
      finishCancel();
      await off;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(h.prefs.nudges).toBe(false);
    expect(h.os).toEqual([]);
  });
});
