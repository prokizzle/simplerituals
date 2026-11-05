import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Typed to accept args: a zero-arg vi.fn cannot receive a spread (TS2556),
// and `reschedule` has to capture its argument for the assertions below.
const h = vi.hoisted(() => ({
  reschedule: vi.fn(async (..._a: unknown[]) => {}),
  cancelAll: vi.fn(async (..._a: unknown[]) => {}),
  ensurePerm: vi.fn(async (..._a: unknown[]) => true),
  hasPerm: vi.fn(async (..._a: unknown[]) => true),
  getEnabled: vi.fn(async (..._a: unknown[]) => false),
  setEnabled: vi.fn(async (..._a: unknown[]) => {}),
  getWindows: vi.fn(async (..._a: unknown[]) => ({ morning: true, afternoon: true, evening: true })),
  alert: vi.fn((..._a: unknown[]) => {}),
  openSettings: vi.fn(async (..._a: unknown[]) => {}),
  // The AppState handler the hook registers, so a foreground can be driven deterministically.
  appStateListener: null as ((state: string) => void) | null,
  isPro: false,
  track: vi.fn(),
}));
vi.mock('../analytics/analytics', () => ({ track: h.track }));

vi.mock('react-native', () => ({
  Alert: { alert: (...a: unknown[]) => h.alert(...a) },
  Linking: { openSettings: (...a: unknown[]) => h.openSettings(...a) },
  AppState: {
    addEventListener: (_event: string, handler: (state: string) => void) => {
      h.appStateListener = handler;
      return { remove: () => { h.appStateListener = null; } };
    },
  },
}));
vi.mock('./scheduler', () => ({
  ensureNotificationPermission: (...a: unknown[]) => h.ensurePerm(...a),
  hasNotificationPermission: (...a: unknown[]) => h.hasPerm(...a),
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

interface AlertButton { text: string; onPress?: () => void }

/** The buttons of the most recent alert, by label. */
function lastAlertButton(text: string): AlertButton {
  const buttons = h.alert.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  const button = buttons?.find((b) => b.text === text);
  if (!button) throw new Error(`No "${text}" button on the alert`);
  return button;
}

async function foreground(state = 'active') {
  await act(async () => {
    h.appStateListener?.(state);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.isPro = false;
  h.appStateListener = null;
  h.getEnabled.mockResolvedValue(false);
  h.ensurePerm.mockResolvedValue(true);
  h.hasPerm.mockResolvedValue(true);
  h.reschedule.mockResolvedValue(undefined);
});

describe('useNudgesToggle', () => {
  it('reports each change that took, and nothing for one that failed (goodparts-1fnw)', async () => {
    const { result } = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => { await result.current.toggleNudges(); });
    await act(async () => { await result.current.toggleNudges(); });
    expect(h.track.mock.calls).toEqual([
      ['reminders_changed', { enabled: true, window: 'all' }],
      ['reminders_changed', { enabled: false, window: 'all' }],
    ]);

    h.track.mockClear();
    h.reschedule.mockRejectedValueOnce(new Error('nope'));
    await act(async () => { await result.current.toggleNudges(); });
    expect(h.track).not.toHaveBeenCalled();
  });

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

describe('useNudgesToggle when the OS has denied permission (goodparts-n8y)', () => {
  async function denyAndToggle() {
    h.ensurePerm.mockResolvedValue(false);
    const rendered = renderHook(() => useNudgesToggle());
    await waitFor(() => expect(rendered.result.current.loaded).toBe(true));
    await act(async () => { await rendered.result.current.toggleNudges(); });
    return rendered;
  }

  it('offers Open Settings and Not now instead of a dead-end OK', async () => {
    await denyAndToggle();
    const buttons = h.alert.mock.calls[0][2] as AlertButton[];
    expect(buttons.map((b) => b.text)).toEqual(['Not now', 'Open Settings']);
  });

  it('Open Settings opens the device settings and leaves the switch off until permission is seen', async () => {
    const { result } = await denyAndToggle();

    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });

    expect(h.openSettings).toHaveBeenCalledTimes(1);
    expect(result.current.nudges).toBe(false);
    expect(h.reschedule).not.toHaveBeenCalled();
  });

  it('turns nudges on without a second tap when the person comes back with permission granted', async () => {
    const { result } = await denyAndToggle();
    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });

    h.hasPerm.mockResolvedValue(true);
    await foreground();

    await waitFor(() => expect(result.current.nudges).toBe(true));
    expect(h.reschedule).toHaveBeenCalledWith({ morning: true, afternoon: false, evening: false });
    expect(h.setEnabled).toHaveBeenCalledWith(true);
    // The OS state was read, never requested again: the prompt is asked for once.
    expect(h.ensurePerm).toHaveBeenCalledTimes(1);
  });

  it('stays off, and does not nag again, when the person comes back without granting', async () => {
    const { result } = await denyAndToggle();
    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });

    h.hasPerm.mockResolvedValue(false);
    await foreground();

    expect(h.hasPerm).toHaveBeenCalledTimes(1);
    expect(result.current.nudges).toBe(false);
    expect(h.reschedule).not.toHaveBeenCalled();
    expect(h.alert).toHaveBeenCalledTimes(1);

    // Only the first return is watched; later foregrounds are ordinary.
    h.hasPerm.mockResolvedValue(true);
    await foreground();
    expect(h.hasPerm).toHaveBeenCalledTimes(1);
    expect(result.current.nudges).toBe(false);
  });

  it('Not now leaves the switch off, and a later foreground changes nothing', async () => {
    const { result } = await denyAndToggle();

    await act(async () => { lastAlertButton('Not now').onPress?.(); });
    await foreground();

    expect(h.openSettings).not.toHaveBeenCalled();
    expect(h.hasPerm).not.toHaveBeenCalled();
    expect(h.reschedule).not.toHaveBeenCalled();
    expect(result.current.nudges).toBe(false);
  });

  it('ignores a background transition after Open Settings', async () => {
    await denyAndToggle();
    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });

    await foreground('background');
    expect(h.hasPerm).not.toHaveBeenCalled();

    // The return itself still counts.
    await foreground('active');
    expect(h.hasPerm).toHaveBeenCalledTimes(1);
  });

  it('does not claim reminders are on when the schedule after returning fails', async () => {
    const { result } = await denyAndToggle();
    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });
    h.reschedule.mockRejectedValue(new Error('nope'));

    await foreground();

    await waitFor(() => expect(h.alert).toHaveBeenCalledTimes(2));
    expect(result.current.nudges).toBe(false);
    expect(h.setEnabled).toHaveBeenLastCalledWith(false);
  });

  it('a failed permission read after returning asks for a retry, and a later tap still works', async () => {
    const { result } = await denyAndToggle();
    await act(async () => { lastAlertButton('Open Settings').onPress?.(); });
    h.hasPerm.mockRejectedValueOnce(new Error('bridge down'));

    await foreground();

    await waitFor(() => expect(h.alert).toHaveBeenCalledTimes(2));
    expect(h.alert.mock.calls[1][0]).toBe('Couldn’t enable reminders');
    expect(result.current.nudges).toBe(false);
    expect(h.reschedule).not.toHaveBeenCalled();

    // The in-flight guard was released: the next tap goes through.
    h.ensurePerm.mockResolvedValue(true);
    await act(async () => { await result.current.toggleNudges(); });
    expect(h.reschedule).toHaveBeenCalledTimes(1);
    expect(result.current.nudges).toBe(true);
  });

  it('removes its foreground listener on unmount', async () => {
    const { unmount } = await denyAndToggle();
    expect(h.appStateListener).not.toBeNull();
    unmount();
    expect(h.appStateListener).toBeNull();
  });
});
