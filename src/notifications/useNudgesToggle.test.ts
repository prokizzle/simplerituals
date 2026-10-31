import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Typed to accept args: a zero-arg vi.fn cannot receive a spread (TS2556),
// and `reschedule` has to capture its argument for the assertions below.
const h = vi.hoisted(() => ({
  reschedule: vi.fn(async (..._a: unknown[]) => {}),
  cancelAll: vi.fn(async (..._a: unknown[]) => {}),
  ensurePerm: vi.fn(async (..._a: unknown[]) => true),
  getEnabled: vi.fn(async (..._a: unknown[]) => false),
  setEnabled: vi.fn(async (..._a: unknown[]) => {}),
  getWindows: vi.fn(async (..._a: unknown[]) => ({ morning: true, afternoon: true, evening: true })),
  alert: vi.fn((..._a: unknown[]) => {}),
  isPro: false,
}));

vi.mock('react-native', () => ({ Alert: { alert: (...a: unknown[]) => h.alert(...a) } }));
vi.mock('./scheduler', () => ({
  ensureNotificationPermission: (...a: unknown[]) => h.ensurePerm(...a),
  rescheduleWindowReminders: (...a: unknown[]) => h.reschedule(...a),
  cancelAllReminders: (...a: unknown[]) => h.cancelAll(...a),
  filterUnlockedWindows: (enabled: Record<string, boolean>, isPro: boolean) =>
    (isPro ? enabled : { ...enabled, afternoon: false, evening: false }),
}));
vi.mock('./prefs', () => ({
  getNotificationsEnabled: (...a: unknown[]) => h.getEnabled(...a),
  setNotificationsEnabled: (...a: unknown[]) => h.setEnabled(...a),
  getEnabledWindows: (...a: unknown[]) => h.getWindows(...a),
}));
vi.mock('../revenuecat/provider', () => ({ useRevenueCat: () => ({ isPro: h.isPro }) }));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));

import { useNudgesToggle } from './useNudgesToggle';

beforeEach(() => {
  vi.clearAllMocks();
  h.isPro = false;
  h.getEnabled.mockResolvedValue(false);
  h.ensurePerm.mockResolvedValue(true);
  h.reschedule.mockResolvedValue(undefined);
});

describe('useNudgesToggle', () => {
  it('schedules only unlocked windows when switched on', async () => {
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => { await result.current.toggleNudges(); });

    // A free user turning on nudges must not be scheduled 12:00 and 19:00
    // reminders for windows the paywall would then refuse to open.
    expect(h.reschedule).toHaveBeenCalledWith({
      morning: true, afternoon: false, evening: false,
    });
    expect(result.current.nudges).toBe(true);
  });

  it('schedules every saved window once the full day is unlocked', async () => {
    h.isPro = true;
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => { await result.current.toggleNudges(); });

    expect(h.reschedule).toHaveBeenCalledWith({
      morning: true, afternoon: true, evening: true,
    });
  });

  it('does not claim reminders are on when scheduling fails', async () => {
    h.reschedule.mockRejectedValue(new Error('nope'));
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => { await result.current.toggleNudges(); });

    expect(result.current.nudges).toBe(false);
    expect(h.alert).toHaveBeenCalled();
  });

  it('reports not loaded, and takes no tap, until the saved value has been read (goodparts-hx1)', async () => {
    let resolveRead!: (value: boolean) => void;
    h.getEnabled.mockReturnValue(new Promise<boolean>((resolve) => { resolveRead = resolve; }));
    const { result } = renderHook(() => useNudgesToggle());

    expect(result.current.loaded).toBe(false);
    expect(result.current.nudges).toBe(false);
    // A tap before the read: the switch would otherwise turn on from a false it never checked.
    await act(async () => { await result.current.toggleNudges(); });
    expect(h.ensurePerm).not.toHaveBeenCalled();
    expect(h.reschedule).not.toHaveBeenCalled();
    expect(h.setEnabled).not.toHaveBeenCalled();

    await act(async () => { resolveRead(true); });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.nudges).toBe(true);
  });

  it('is loaded, and off, once a saved off has been read', async () => {
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.nudges).toBe(false);
  });

  it('tells someone who denied permission where to turn it back on', async () => {
    h.ensurePerm.mockResolvedValue(false);
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => { await result.current.toggleNudges(); });

    expect(h.reschedule).not.toHaveBeenCalled();
    // Spaced app name, matching app.json expo.name and the App Store listing.
    expect(String(h.alert.mock.calls[0][1])).toContain('Simple Rituals');
  });
});
