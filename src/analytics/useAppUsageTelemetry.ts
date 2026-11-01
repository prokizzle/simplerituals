import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as Notifications from 'expo-notifications';
import { track } from './analytics';

type NotificationResponse = Notifications.NotificationResponse;

/** How long the app must be away before coming back counts as an open. */
export const MIN_AWAY_FOR_OPEN_MS = 30_000;

/** One tap, however it reaches the app: the cold-start read and the listener can both see it. */
function responseKey(response: NotificationResponse): string {
  const { notification } = response;
  return `${notification.request.identifier}:${notification.date}`;
}

/**
 * `app_opened` on mount and on each return from the background, and `notification_opened` for a
 * reminder tap (decision 035). Every counted tap is cleared from Expo's last-response cache, so a
 * later launch or JS reload does not count it again. Nothing about the notification itself is sent.
 */
export function useAppUsageTelemetry(): void {
  useEffect(() => {
    track('app_opened', { source: 'cold_start' });
    const seen = new Set<string>();
    const noteTap = (response: NotificationResponse | null) => {
      if (!response) return;
      // Expo keeps the last response across JS reloads (an OTA restart included): clear it once
      // counted, whichever path saw it, so the next mount does not count the same tap again.
      try {
        Notifications.clearLastNotificationResponse();
      } catch {
        // Telemetry never throws.
      }
      const key = responseKey(response);
      if (seen.has(key)) return;
      seen.add(key);
      track('notification_opened');
    };
    try {
      noteTap(Notifications.getLastNotificationResponse());
    } catch {
      // A native module that is unavailable leaves only the listener; telemetry never throws.
    }
    // iOS can pass through `inactive` on the way back, so remember the background, not the last
    // state. A short trip is not an open: Android reports the Play Billing sheet and permission
    // dialogs as backgrounding the app.
    let backgroundedAt: number | null = null;
    const appState = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'background') backgroundedAt ??= Date.now();
      if (next !== 'active' || backgroundedAt === null) return;
      const away = Date.now() - backgroundedAt;
      backgroundedAt = null;
      if (away >= MIN_AWAY_FOR_OPEN_MS) track('app_opened', { source: 'foreground' });
    });
    const taps = Notifications.addNotificationResponseReceivedListener(noteTap);
    return () => {
      appState.remove();
      taps.remove();
    };
  }, []);
}
