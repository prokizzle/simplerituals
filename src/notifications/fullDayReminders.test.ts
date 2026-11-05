import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// Decision 036 (goodparts-je8r): every part of the day is free, and opening it adds no reminder
// nobody agreed to. A person who allowed reminders before it was only ever sent the morning one;
// their saved set reads all on (SIM-241 saved every window as on while afternoon and evening were
// locked), so it is carried over once to morning only. These run the real preference store, the
// real window gate and the real launch sync; only the OS scheduler and the native storage module
// are stubbed.
const h = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: vi.fn(async (k: string) => store.get(k) ?? null),
      setItem: vi.fn(async (k: string, v: string) => {
        store.set(k, v);
      }),
    },
    reschedule: vi.fn(async (..._a: unknown[]) => {}),
    isPro: false,
  };
});

vi.mock('@react-native-async-storage/async-storage', () => ({ default: h.storage }));
// The real scheduler module is loaded for its entitlement filter; its native imports are stubbed
// as scheduler.test.ts stubs them.
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  AndroidImportance: { DEFAULT: 3 },
}));
vi.mock('./scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduler')>()),
  rescheduleWindowReminders: (...a: unknown[]) => h.reschedule(...a),
}));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: h.isPro }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: vi.fn() }));

import { getEnabledWindows, setEnabledWindows, ALL_WINDOWS_ON } from './prefs';
import { useReminderSync } from './useReminderSync';
import { useWindowReminders } from './useWindowReminders';

const WINDOWS_KEY = 'simplerituals.enabledWindows';
const VERSION_KEY = 'simplerituals.enabledWindowsVersion';
const ONLY_MORNING = { morning: true, afternoon: false, evening: false };
const NONE = { morning: false, afternoon: false, evening: false };

/** A set saved by a build from before decision 036, with that build's marker (none on 1.0.x). */
function savedBefore036(windows: object, version: string | null): void {
  h.store.set(WINDOWS_KEY, JSON.stringify(windows));
  if (version) h.store.set(VERSION_KEY, version);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.store.clear();
  h.isPro = false;
  h.store.set('simplerituals.notificationsEnabled', 'true');
});

describe('the saved reminder windows', () => {
  it('are all on for a fresh install', async () => {
    expect(await getEnabledWindows()).toEqual(ALL_WINDOWS_ON);
  });

  it('carry a set saved while afternoon and evening were sold over to morning only, once', async () => {
    savedBefore036(ALL_WINDOWS_ON, '2');

    expect(await getEnabledWindows()).toEqual(ONLY_MORNING);
    expect(JSON.parse(h.store.get(WINDOWS_KEY)!)).toEqual(ONLY_MORNING);
    expect(h.store.get(VERSION_KEY)).toBe('3');
  });

  it('keep a morning reminder the person had turned off, off', async () => {
    savedBefore036({ morning: false, afternoon: true, evening: true }, '2');

    expect(await getEnabledWindows()).toEqual(NONE);
  });

  it('carry a 1.0.x set over to the morning reminder it was sent', async () => {
    savedBefore036({ morning: false, afternoon: false, evening: true }, null);

    expect(await getEnabledWindows()).toEqual(ONLY_MORNING);
    expect(h.store.get(VERSION_KEY)).toBe('3');
  });

  it('keep a window turned on after the carry-over', async () => {
    savedBefore036(ALL_WINDOWS_ON, '2');
    await getEnabledWindows();

    // The Settings switch, now shown for every part of the day.
    await setEnabledWindows({ morning: true, afternoon: true, evening: false });

    expect(await getEnabledWindows()).toEqual({ morning: true, afternoon: true, evening: false });
  });

  it('do not carry over a choice saved by this version', async () => {
    await setEnabledWindows({ morning: true, afternoon: false, evening: true });

    expect(await getEnabledWindows()).toEqual({ morning: true, afternoon: false, evening: true });
  });

  it('carry an older install with no saved set over to the morning alone', async () => {
    // A 1.0 setup that was skipped, with nudges turned on later in Settings: neither saved a set.
    h.store.set('simplerituals.onboardingComplete', 'true');

    expect(await getEnabledWindows()).toEqual(ONLY_MORNING);
    expect(JSON.parse(h.store.get(WINDOWS_KEY)!)).toEqual(ONLY_MORNING);
    expect(h.store.get(VERSION_KEY)).toBe('3');
  });

  it.each([['null'], ['{}'], ['[]'], ['{"morning":"false","afternoon":"false","evening":"false"}'], ['{"morning":true}']])(
    'fall back to the morning alone for a saved set that is not a window set: %s',
    async (raw) => {
      h.store.set(WINDOWS_KEY, raw);
      h.store.set(VERSION_KEY, '3');

      expect(await getEnabledWindows()).toEqual(ONLY_MORNING);
    },
  );

  it('fall back to the morning alone when storage cannot be read', async () => {
    h.storage.getItem.mockRejectedValueOnce(new Error('storage unavailable'));

    expect(await getEnabledWindows()).toEqual(ONLY_MORNING);
  });
});

describe('opening every part of the day', () => {
  it('adds no afternoon or evening reminder for someone who allowed reminders before it', async () => {
    savedBefore036(ALL_WINDOWS_ON, '2');

    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith(ONLY_MORNING);
  });

  it('adds no afternoon or evening reminder for an older install that never saved a set', async () => {
    h.store.set('simplerituals.onboardingComplete', 'true');

    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith(ONLY_MORNING);
  });

  it('reminds a new install for every part of the day', async () => {
    await setEnabledWindows({ ...ALL_WINDOWS_ON }); // what onboarding saves

    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith(ALL_WINDOWS_ON);
  });

  it('keeps a window the person turned off, off', async () => {
    await setEnabledWindows({ morning: true, afternoon: false, evening: true });

    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith({ morning: true, afternoon: false, evening: true });
  });

  it('does not depend on Pro', async () => {
    await setEnabledWindows({ ...ALL_WINDOWS_ON });
    const { rerender } = renderHook(() => useReminderSync());
    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));

    h.isPro = true;
    rerender();

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(2));
    expect(h.reschedule).toHaveBeenLastCalledWith(ALL_WINDOWS_ON);
  });

  it('gives a free user a reminder switch for every part of the day', async () => {
    const { result } = renderHook(() => useWindowReminders());

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.unlocked).toEqual({ morning: true, afternoon: true, evening: true });
  });
});
