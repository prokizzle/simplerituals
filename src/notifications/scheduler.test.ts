import { describe, it, expect, beforeEach, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());

const platform = vi.hoisted(() => ({ OS: 'ios' }));
const { scheduleMock, cancelMock, getPermMock, reqPermMock, channelMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
  cancelMock: vi.fn(),
  getPermMock: vi.fn(),
  reqPermMock: vi.fn(),
  channelMock: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: platform }));
const track = vi.hoisted(() => vi.fn());
vi.mock('../analytics/analytics', () => ({ track }));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: (...a: unknown[]) => getPermMock(...a),
  requestPermissionsAsync: (...a: unknown[]) => reqPermMock(...a),
  cancelAllScheduledNotificationsAsync: (...a: unknown[]) => cancelMock(...a),
  scheduleNotificationAsync: (...a: unknown[]) => scheduleMock(...a),
  setNotificationChannelAsync: (...a: unknown[]) => channelMock(...a),
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  AndroidImportance: { DEFAULT: 3 },
}));

import {
  buildWindowReminders,
  rescheduleWindowReminders,
  cancelAllReminders,
  ensureNotificationPermission,
  hasNotificationPermission,
  filterUnlockedWindows,
  WINDOW_START,
} from './scheduler';
import { windowStartLabel } from '../data/rituals';

describe('buildWindowReminders', () => {
  it('returns one reminder per enabled window at its start time', () => {
    const reminders = buildWindowReminders({ morning: true, afternoon: false, evening: true });
    expect(reminders.map((r) => r.window)).toEqual(['morning', 'evening']);
    expect(reminders[0]).toMatchObject({ hour: WINDOW_START.morning.hour, minute: 0 });
    expect(reminders[1]).toMatchObject({ hour: WINDOW_START.evening.hour });
    expect(reminders[0].title.length).toBeGreaterThan(0);
  });

  it('returns nothing when all windows are disabled', () => {
    expect(buildWindowReminders({ morning: false, afternoon: false, evening: false })).toEqual([]);
  });
});

describe('rescheduleWindowReminders', () => {
  beforeEach(() => {
    scheduleMock.mockReset();
    cancelMock.mockReset();
  });

  it('cancels existing reminders then schedules a daily trigger per enabled window', async () => {
    await rescheduleWindowReminders({ morning: true, afternoon: true, evening: false });
    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock).toHaveBeenCalledTimes(2);
    const trigger = scheduleMock.mock.calls[0][0].trigger;
    expect(trigger).toMatchObject({ type: 'daily', hour: 6, minute: 0 });
  });

  it('cancels but schedules nothing when no window is enabled', async () => {
    await rescheduleWindowReminders({ morning: false, afternoon: false, evening: false });
    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock).not.toHaveBeenCalled();
  });

  it('serializes cancellation after an in-progress reschedule', async () => {
    const order: string[] = [];
    let finishFirstCancel!: () => void;
    cancelMock
      .mockImplementationOnce(() => {
        order.push('reschedule-cancel');
        return new Promise<void>((resolve) => { finishFirstCancel = resolve; });
      })
      .mockImplementationOnce(async () => { order.push('off-cancel'); });
    scheduleMock.mockImplementation(async () => { order.push('schedule'); });

    const reschedule = rescheduleWindowReminders({ morning: true, afternoon: false, evening: false });
    await vi.waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(1));
    const cancellation = cancelAllReminders();
    expect(cancelMock).toHaveBeenCalledTimes(1);

    finishFirstCancel();
    await Promise.all([reschedule, cancellation]);

    expect(order).toEqual(['reschedule-cancel', 'schedule', 'off-cancel']);
  });
});

describe('ensureNotificationPermission', () => {
  beforeEach(() => {
    getPermMock.mockReset();
    reqPermMock.mockReset();
    channelMock.mockReset();
    platform.OS = 'ios';
  });

  it('creates the Android reminder channel before asking, so Android 13+ can prompt', async () => {
    platform.OS = 'android';
    const order: string[] = [];
    channelMock.mockImplementation(async () => { order.push('channel'); });
    getPermMock.mockImplementation(async () => {
      order.push('get');
      return { granted: false, canAskAgain: true };
    });
    reqPermMock.mockImplementation(async () => {
      order.push('request');
      return { granted: true };
    });

    expect(await ensureNotificationPermission()).toBe(true);
    expect(order).toEqual(['channel', 'get', 'request']);
    expect(channelMock).toHaveBeenCalledWith('reminders', expect.objectContaining({ name: 'Ritual reminders' }));
  });

  it('creates no channel on iOS', async () => {
    getPermMock.mockResolvedValue({ granted: true, canAskAgain: true });
    await ensureNotificationPermission();
    expect(channelMock).not.toHaveBeenCalled();
  });

  it('returns true immediately when already granted', async () => {
    getPermMock.mockResolvedValue({ granted: true, canAskAgain: true });
    expect(await ensureNotificationPermission()).toBe(true);
    expect(reqPermMock).not.toHaveBeenCalled();
  });

  it('requests when undetermined and returns the result', async () => {
    getPermMock.mockResolvedValue({ granted: false, canAskAgain: true });
    reqPermMock.mockResolvedValue({ granted: true });
    expect(await ensureNotificationPermission()).toBe(true);
    expect(reqPermMock).toHaveBeenCalledTimes(1);
  });

  it('reports the answer to the system prompt, and nothing when no prompt was shown (goodparts-1fnw)', async () => {
    track.mockClear();
    getPermMock.mockResolvedValue({ granted: false, canAskAgain: true });
    reqPermMock.mockResolvedValueOnce({ granted: true }).mockResolvedValueOnce({ granted: false });
    await ensureNotificationPermission();
    await ensureNotificationPermission();
    expect(track.mock.calls).toEqual([
      ['notification_permission', { result: 'granted' }],
      ['notification_permission', { result: 'denied' }],
    ]);

    track.mockClear();
    getPermMock.mockResolvedValue({ granted: true, canAskAgain: true });
    await ensureNotificationPermission();
    getPermMock.mockResolvedValue({ granted: false, canAskAgain: false });
    await ensureNotificationPermission();
    expect(track).not.toHaveBeenCalled();
  });

  it('does not re-prompt when permission is permanently denied', async () => {
    getPermMock.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await ensureNotificationPermission()).toBe(false);
    expect(reqPermMock).not.toHaveBeenCalled();
  });
});

describe('hasNotificationPermission', () => {
  beforeEach(() => {
    getPermMock.mockReset();
    reqPermMock.mockReset();
  });

  it('reports the OS state without prompting', async () => {
    // The check after someone returns from device settings (goodparts-n8y): it must never turn
    // into a second permission prompt, whatever canAskAgain says.
    getPermMock.mockResolvedValue({ granted: false, canAskAgain: true });
    expect(await hasNotificationPermission()).toBe(false);
    getPermMock.mockResolvedValue({ granted: true, canAskAgain: false });
    expect(await hasNotificationPermission()).toBe(true);
    expect(reqPermMock).not.toHaveBeenCalled();
  });
});

describe('filterUnlockedWindows', () => {
  const ALL_ON = { morning: true, afternoon: true, evening: true };

  it('keeps only morning for a free user', () => {
    // The defect this exists to prevent: a free user turning on nudges was
    // scheduled 12:00 and 19:00 reminders for windows the paywall then refused
    // to open — the app interrupting someone twice a day to advertise a purchase.
    expect(filterUnlockedWindows(ALL_ON, false, true)).toEqual({
      morning: true, afternoon: false, evening: false,
    });
  });

  it('keeps all three for a Pro user', () => {
    expect(filterUnlockedWindows(ALL_ON, true, true)).toEqual(ALL_ON);
  });

  it('keeps all three when RevenueCat is unconfigured', () => {
    // isWindowUnlocked opens everything when RC is unconfigured so nobody is
    // trapped on a locked window with no way to buy. Reminders must agree, or a
    // build with no RC keys nudges only for morning while every window is open.
    expect(filterUnlockedWindows(ALL_ON, false, false)).toEqual(ALL_ON);
  });

  it('never adds a window the person switched off', () => {
    expect(filterUnlockedWindows({ morning: false, afternoon: true, evening: true }, true, true))
      .toEqual({ morning: false, afternoon: true, evening: true });
  });

  it('drops locked windows before they reach the reminder list', () => {
    const reminders = buildWindowReminders(filterUnlockedWindows(ALL_ON, false, true));
    expect(reminders.map((r) => r.window)).toEqual(['morning']);
  });
});

describe('window start times are shared, not duplicated', () => {
  it('schedules exactly the times the onboarding preview displays', () => {
    // The regression this guards: NotifyScreen hardcoded 13:00 / 19:30 while
    // the scheduler fired 12:00 / 19:00, so first run promised nudges that
    // never arrived. Both now read WINDOW_START from data/rituals.ts.
    for (const r of buildWindowReminders({ morning: true, afternoon: true, evening: true })) {
      const fired = `${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')}`;
      expect(fired).toBe(windowStartLabel(r.window));
    }
  });

  it('fires the afternoon window at 12:00, not the 13:00 onboarding used to claim', () => {
    expect(windowStartLabel('afternoon')).toBe('12:00');
    expect(windowStartLabel('evening')).toBe('19:00');
  });
});

describe('rescheduleWindowReminders serialisation', () => {
  it('never interleaves two overlapping reschedules', async () => {
    // The body cancels everything then adds back one at a time. Un-serialised,
    // two concurrent runs interleave as cancel/cancel/add/add and leave
    // duplicate daily reminders on the device.
    const order: string[] = [];
    cancelMock.mockImplementation(async () => {
      order.push('cancel');
      await new Promise((r) => setTimeout(r, 5));
    });
    scheduleMock.mockImplementation(async () => { order.push('add'); });

    const all = { morning: true, afternoon: true, evening: true };
    await Promise.all([rescheduleWindowReminders(all), rescheduleWindowReminders(all)]);

    // Two complete cancel-then-add-all runs, never intermixed.
    expect(order).toEqual([
      'cancel', 'add', 'add', 'add',
      'cancel', 'add', 'add', 'add',
    ]);
  });

  it('lets a later reschedule succeed after an earlier one fails', async () => {
    cancelMock.mockImplementation(async () => {});
    scheduleMock.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);

    const first = rescheduleWindowReminders({ morning: true, afternoon: false, evening: false });
    await expect(first).rejects.toThrow('boom');

    // A poisoned chain would reject here too, silently disabling every future
    // reschedule for the life of the process.
    await expect(
      rescheduleWindowReminders({ morning: true, afternoon: false, evening: false }),
    ).resolves.toBeUndefined();
  });
});
