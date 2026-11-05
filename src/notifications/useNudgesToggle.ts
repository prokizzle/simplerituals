import { useState, useEffect, useCallback, useRef } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import {
  ensureNotificationPermission,
  hasNotificationPermission,
  rescheduleWindowReminders,
  cancelAllReminders,
  filterUnlockedWindows,
} from './scheduler';
import { getNotificationsEnabled, setNotificationsEnabled, getEnabledWindows } from './prefs';
import { withReminderLock } from './reminderLock';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { reportHandledError } from '../utils/reportHandledError';
import { track } from '../analytics/analytics';

interface NudgesToggle {
  nudges: boolean;
  /** False until the saved preference has been read; the switch takes no tap before then. */
  loaded: boolean;
  toggleNudges: () => Promise<void>;
}

/** "Gentle nudges" master toggle: reflects the saved preference and schedules
 *  or cancels reminders, requesting OS permission when turning on. */
export function useNudgesToggle(): NudgesToggle {
  const [nudges, setNudges] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { isPro } = useRevenueCat();
  // Guards against overlapping runs from rapid taps (stale `nudges` captures).
  const inFlight = useRef(false);
  // Set when the person leaves for device settings from the denied alert; the next foreground
  // checks whether they granted permission there (goodparts-n8y).
  const awaitingSettings = useRef(false);

  /** Saved preferences minus any window the paywall would refuse to open. */
  const unlockedWindows = useCallback(
    async () => filterUnlockedWindows(await getEnabledWindows(), isPro, isRevenueCatConfigured),
    [isPro],
  );

  useEffect(() => {
    let active = true;
    getNotificationsEnabled().then((v) => {
      if (!active) return;
      setNudges(v);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  /** Schedule, then flip on. Only marks enabled once scheduling actually succeeds, so the
   *  toggle never claims reminders are on while none are scheduled. */
  const enable = useCallback(async () => {
    try {
      await rescheduleWindowReminders(await unlockedWindows());
      setNudges(true);
      await setNotificationsEnabled(true);
      track('reminders_changed', { enabled: true, window: 'all' });
    } catch {
      setNudges(false);
      await setNotificationsEnabled(false);
      Alert.alert('Couldn’t enable reminders', 'Please try again.');
    }
  }, [unlockedWindows]);

  // Back from device settings: if permission is now granted, finish the turn-on the person
  // started, without a second tap. The OS state is read, never requested again. Without it the
  // switch stays off, which is the truth, and nothing nags.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !awaitingSettings.current) return;
      awaitingSettings.current = false;
      if (inFlight.current) return;
      inFlight.current = true;
      void withReminderLock(async () => {
        if (await hasNotificationPermission()) await enable();
      })
        .catch((error: unknown) => {
          // enable() handles its own failures; this is the permission read. The switch stays
          // off, which is the truth, and a tap still works afterwards.
          reportHandledError('Notification permission not read after settings', error);
          Alert.alert('Couldn’t enable reminders', 'Please try again.');
        })
        .finally(() => {
          inFlight.current = false;
        });
    });
    return () => subscription.remove();
  }, [enable]);

  const openDeviceSettings = useCallback(() => {
    awaitingSettings.current = true;
    Linking.openSettings().catch((error: unknown) => {
      awaitingSettings.current = false;
      reportHandledError('Device settings did not open', error);
    });
  }, []);

  const toggleNudges = useCallback(async () => {
    // Before the saved value is read, `nudges` is a placeholder: a tap would turn reminders on
    // from an "off" nobody checked, or cancel a schedule the switch never showed (goodparts-hx1).
    if (!loaded || inFlight.current) return;
    inFlight.current = true;
    try {
    // The whole change, preference read to schedule write, runs under the shared reminder lock,
    // so a window switch cannot reschedule between this cancel and the "off" it saves.
    await withReminderLock(async () => {
    if (nudges) {
      // Cancel first; only mark off once it succeeds, so the toggle never claims
      // reminders are off while the OS still has them scheduled.
      try {
        await cancelAllReminders();
        setNudges(false);
        await setNotificationsEnabled(false);
        track('reminders_changed', { enabled: false, window: 'all' });
      } catch {
        Alert.alert('Couldn’t turn off reminders', 'Please try again.');
      }
      return;
    }
    const granted = await ensureNotificationPermission();
    if (!granted) {
      Alert.alert(
        'Notifications are off',
        'Enable notifications for Simple Rituals in your device settings to get gentle nudges.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: openDeviceSettings },
        ],
      );
      return;
    }
    await enable();
    });
    } finally {
      inFlight.current = false;
    }
  }, [nudges, loaded, enable, openDeviceSettings]);

  return { nudges, loaded, toggleNudges };
}
