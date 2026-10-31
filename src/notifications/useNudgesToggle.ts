import { useState, useEffect, useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import {
  ensureNotificationPermission,
  rescheduleWindowReminders,
  cancelAllReminders,
  filterUnlockedWindows,
} from './scheduler';
import { getNotificationsEnabled, setNotificationsEnabled, getEnabledWindows } from './prefs';
import { withReminderLock } from './reminderLock';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';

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
      );
      return;
    }
    // Only mark enabled once scheduling actually succeeds, so the toggle never
    // claims reminders are on while none are scheduled.
    try {
      await rescheduleWindowReminders(await unlockedWindows());
      setNudges(true);
      await setNotificationsEnabled(true);
    } catch {
      setNudges(false);
      await setNotificationsEnabled(false);
      Alert.alert('Couldn’t enable reminders', 'Please try again.');
    }
    });
    } finally {
      inFlight.current = false;
    }
  }, [nudges, loaded, unlockedWindows]);

  return { nudges, loaded, toggleNudges };
}
