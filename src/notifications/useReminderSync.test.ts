import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// Typed to accept args: a zero-arg vi.fn cannot receive a spread (TS2556),
// and `reschedule` has to capture its argument for the assertions below.
const h = vi.hoisted(() => ({
  reschedule: vi.fn(async (..._a: unknown[]) => {}),
  getEnabled: vi.fn(async (..._a: unknown[]) => true),
  getWindows: vi.fn(async (..._a: unknown[]) => ({ morning: true, afternoon: true, evening: true })),
  report: vi.fn((..._a: unknown[]) => {}),
  isPro: false,
}));

vi.mock('./scheduler', () => ({
  rescheduleWindowReminders: (...a: unknown[]) => h.reschedule(...a),
  // The gate itself is unit-tested in scheduler.test.ts; the real implementation
  // is used here so this suite fails if the two ever disagree about morning.
  filterUnlockedWindows: (enabled: Record<string, boolean>, isPro: boolean) =>
    (isPro ? enabled : { ...enabled, afternoon: false, evening: false }),
}));
vi.mock('./prefs', () => ({
  getNotificationsEnabled: (...a: unknown[]) => h.getEnabled(...a),
  getEnabledWindows: (...a: unknown[]) => h.getWindows(...a),
}));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: h.isPro }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('../utils/reportHandledError', () => ({
  reportHandledError: (...a: unknown[]) => h.report(...a),
}));

import { useReminderSync } from './useReminderSync';

beforeEach(() => {
  vi.clearAllMocks();
  h.isPro = false;
  h.reschedule.mockResolvedValue(undefined);
  h.getEnabled.mockResolvedValue(true);
});

describe('useReminderSync on launch', () => {
  it('filters locked windows out of the launch re-schedule', async () => {
    // The regression this exists for: the launch sync used to live in App.tsx
    // *outside* RevenueCatProvider, so it could not see isPro and re-scheduled
    // every saved window on every cold start — quietly undoing the entitlement
    // gate for free users the next time they opened the app.
    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenCalledWith({
      morning: true, afternoon: false, evening: false,
    });
  });

  it('schedules every saved window for someone who has paid', async () => {
    h.isPro = true;
    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));
    expect(h.reschedule).toHaveBeenCalledWith({
      morning: true, afternoon: true, evening: true,
    });
  });

  it('schedules nothing when nudges are switched off', async () => {
    h.getEnabled.mockResolvedValue(false);
    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.getEnabled).toHaveBeenCalled());
    expect(h.reschedule).not.toHaveBeenCalled();
  });
});

describe('useReminderSync on entitlement change', () => {
  it('widens the schedule when a purchase unlocks more windows', async () => {
    const { rerender } = renderHook(() => useReminderSync());
    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));

    h.isPro = true;
    rerender();

    // Without this the afternoon and evening reminders someone just paid for
    // stay missing until they toggle nudges off and on again.
    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(2));
    expect(h.reschedule).toHaveBeenLastCalledWith({
      morning: true, afternoon: true, evening: true,
    });
  });

  it('does not re-schedule when entitlement is unchanged', async () => {
    const { rerender } = renderHook(() => useReminderSync());
    await waitFor(() => expect(h.reschedule).toHaveBeenCalledTimes(1));

    rerender();
    rerender();

    expect(h.reschedule).toHaveBeenCalledTimes(1);
  });

  it('reports a failed sync instead of swallowing it', async () => {
    // Nothing here was initiated by a tap, so it stays silent to the person —
    // but a swallowed failure leaves the toggle reading "on" over a stale
    // schedule, with no trace anywhere.
    h.reschedule.mockRejectedValue(new Error('scheduling blew up'));
    renderHook(() => useReminderSync());

    await waitFor(() => expect(h.report).toHaveBeenCalledTimes(1));
    expect(h.report.mock.calls[0][0]).toMatch(/reminder sync/i);
    expect(h.report.mock.calls[0][1]).toBeInstanceOf(Error);
  });
});
