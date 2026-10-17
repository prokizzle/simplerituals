import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// SIM-241: someone who buys the full day gets a reminder for each part of the day it opens.
// Onboarding used to save only the first ritual's window as on, and nothing turned the others
// on later, so a full-day buyer kept getting one reminder a day for good. These run the real
// preference store, the real entitlement filter and the real launch sync; only the OS
// scheduler and the native storage module are stubbed.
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

const WINDOWS_KEY = 'simplerituals.enabledWindows';
const ONLY_MORNING = { morning: true, afternoon: false, evening: false };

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

  it('repair a single window that an older onboarding saved, once', async () => {
    // What 1.0.x onboarding wrote: only the first ritual's window on. No released build ever
    // let a person turn a single window off, so this is the bug, not a choice.
    h.store.set(WINDOWS_KEY, JSON.stringify(ONLY_MORNING));

    expect(await getEnabledWindows()).toEqual(ALL_WINDOWS_ON);
    expect(JSON.parse(h.store.get(WINDOWS_KEY)!)).toEqual(ALL_WINDOWS_ON);
  });

  it('keep a window that was turned off after the repair', async () => {
    h.store.set(WINDOWS_KEY, JSON.stringify(ONLY_MORNING));
    await getEnabledWindows();

    // A later, deliberate change (the per-window switch a store build will add) is the person's.
    await setEnabledWindows({ morning: true, afternoon: true, evening: false });

    expect(await getEnabledWindows()).toEqual({ morning: true, afternoon: true, evening: false });
  });

  it('do not repair a choice saved by this version, even before the repair ever ran', async () => {
    await setEnabledWindows({ morning: true, afternoon: false, evening: true });

    expect(await getEnabledWindows()).toEqual({ morning: true, afternoon: false, evening: true });
  });

  it('fall back to all on when storage cannot be read', async () => {
    h.storage.getItem.mockRejectedValueOnce(new Error('storage unavailable'));

    expect(await getEnabledWindows()).toEqual(ALL_WINDOWS_ON);
  });
});

describe('unlocking the full day', () => {
  it('adds the afternoon and evening reminders for someone who onboarded on 1.0.x', async () => {
    h.store.set(WINDOWS_KEY, JSON.stringify(ONLY_MORNING));
    const { rerender } = renderHook(() => useReminderSync());
    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith(ONLY_MORNING);

    h.isPro = true; // a purchase or a restore
    rerender();

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(2));
    expect(h.reschedule).toHaveBeenLastCalledWith(ALL_WINDOWS_ON);
  });

  it('keeps a window the person turned off, off', async () => {
    await setEnabledWindows({ morning: true, afternoon: false, evening: true });
    h.isPro = true;

    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith({ morning: true, afternoon: false, evening: true });
  });

  it('never reminds a free user about a locked window, whatever is saved', async () => {
    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenLastCalledWith(ONLY_MORNING);
  });
});
