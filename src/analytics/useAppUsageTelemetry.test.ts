import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { track, notifications, appState } = vi.hoisted(() => {
  let tapListener: ((response: unknown) => void) | null = null;
  // Expo keeps the last response until it is cleared, across remounts and JS reloads.
  let lastResponse: unknown = null;
  let stateListener: ((state: string) => void) | null = null;
  return {
    track: vi.fn(),
    notifications: {
      getLastNotificationResponse: vi.fn<() => unknown>(() => lastResponse),
      clearLastNotificationResponse: vi.fn(() => { lastResponse = null; }),
      setLastResponse: (response: unknown) => { lastResponse = response; },
      addNotificationResponseReceivedListener: vi.fn((listener: (response: unknown) => void) => {
        tapListener = listener;
        return { remove: vi.fn(() => { tapListener = null; }) };
      }),
      tap: (response: unknown) => {
        lastResponse = response;
        tapListener?.(response);
      },
      hasTapListener: () => tapListener !== null,
    },
    appState: {
      currentState: 'active',
      addEventListener: vi.fn((_type: string, listener: (state: string) => void) => {
        stateListener = listener;
        return { remove: vi.fn(() => { stateListener = null; }) };
      }),
      change: (state: string) => stateListener?.(state),
    },
  };
});

vi.mock('./analytics', () => ({ track }));
vi.mock('expo-notifications', () => notifications);
vi.mock('react-native', () => ({ AppState: appState }));

import { MIN_AWAY_FOR_OPEN_MS, useAppUsageTelemetry } from './useAppUsageTelemetry';

const response = (identifier: string, date = 1) => ({ notification: { request: { identifier }, date } });

describe('app usage telemetry', () => {
  beforeEach(() => {
    track.mockClear();
    notifications.setLastResponse(null);
    notifications.getLastNotificationResponse.mockClear();
    notifications.clearLastNotificationResponse.mockClear();
  });

  it('reports the cold start, and nothing else, on a plain launch', () => {
    renderHook(() => useAppUsageTelemetry());
    expect(track.mock.calls).toEqual([['app_opened', { source: 'cold_start' }]]);
  });

  it('reports a return from the background, through inactive', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    renderHook(() => useAppUsageTelemetry());
    track.mockClear();
    act(() => {
      appState.change('inactive');
      appState.change('active');
    });
    expect(track).not.toHaveBeenCalled();
    act(() => {
      appState.change('background');
      now.mockReturnValue(1_000_000 + MIN_AWAY_FOR_OPEN_MS);
      appState.change('inactive');
      appState.change('active');
      appState.change('active');
    });
    expect(track.mock.calls).toEqual([['app_opened', { source: 'foreground' }]]);
    now.mockRestore();
  });

  it('does not count a short trip away, such as a Play Billing sheet', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_000_000);
    renderHook(() => useAppUsageTelemetry());
    track.mockClear();
    act(() => {
      appState.change('background');
      now.mockReturnValue(5_000_000 + MIN_AWAY_FOR_OPEN_MS - 1);
      appState.change('active');
    });
    expect(track).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it('counts the tap that launched the app once, then clears it', () => {
    notifications.setLastResponse(response('reminder-morning'));
    renderHook(() => useAppUsageTelemetry());
    act(() => notifications.tap(response('reminder-morning')));
    expect(track.mock.calls).toEqual([
      ['app_opened', { source: 'cold_start' }],
      ['notification_opened'],
    ]);
    expect(notifications.getLastNotificationResponse()).toBeNull();
  });

  it('does not count a tap again after a JS reload remounts the app', () => {
    const first = renderHook(() => useAppUsageTelemetry());
    act(() => notifications.tap(response('reminder-evening')));
    first.unmount();
    track.mockClear();
    renderHook(() => useAppUsageTelemetry());
    expect(track.mock.calls).toEqual([['app_opened', { source: 'cold_start' }]]);
  });

  it('counts each tap while the app is running', () => {
    renderHook(() => useAppUsageTelemetry());
    track.mockClear();
    act(() => {
      notifications.tap(response('reminder-evening', 1));
      notifications.tap(response('reminder-evening', 2));
    });
    expect(track.mock.calls).toEqual([['notification_opened'], ['notification_opened']]);
  });

  it('keeps listening when the launch tap cannot be read', () => {
    notifications.getLastNotificationResponse.mockImplementationOnce(() => {
      throw new Error('native module unavailable');
    });
    renderHook(() => useAppUsageTelemetry());
    expect(notifications.hasTapListener()).toBe(true);
  });

  it('still counts a tap when the cache cannot be cleared', () => {
    notifications.clearLastNotificationResponse.mockImplementationOnce(() => {
      throw new Error('native module unavailable');
    });
    renderHook(() => useAppUsageTelemetry());
    track.mockClear();
    act(() => notifications.tap(response('reminder-morning')));
    expect(track.mock.calls).toEqual([['notification_opened']]);
  });

  it('stops listening on unmount', () => {
    const { unmount } = renderHook(() => useAppUsageTelemetry());
    unmount();
    expect(notifications.hasTapListener()).toBe(false);
  });
});
