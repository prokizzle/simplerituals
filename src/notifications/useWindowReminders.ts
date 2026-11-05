import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { TimeOfDay } from '../data/rituals';
import { isWindowUnlocked } from '../config/windowAccess';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { filterUnlockedWindows, rescheduleWindowReminders, type EnabledWindows } from './scheduler';
import { getEnabledWindows, getNotificationsEnabled, setEnabledWindows } from './prefs';
import { withReminderLock } from './reminderLock';
import { reportHandledError } from '../utils/reportHandledError';
import { track } from '../analytics/analytics';

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const ALL_ON: EnabledWindows = { morning: true, afternoon: true, evening: true };

interface WindowReminders {
  enabled: EnabledWindows;
  /** False until the saved set has been read; the switches take no tap before then. */
  loaded: boolean;
  unlocked: Record<TimeOfDay, boolean>;
  toggleWindow: (window: TimeOfDay) => Promise<void>;
}

/**
 * The per-window reminder switches in Settings (SIM-241). A switch saves the person's choice
 * (with the version marker, so the one-time repair never overrides it) and, while gentle nudges
 * are on, reschedules at once: the saved windows the person can open. A locked window does nothing.
 */
export function useWindowReminders(): WindowReminders {
  const { isPro } = useRevenueCat();
  const [enabled, setEnabled] = useState<EnabledWindows>(ALL_ON);
  const [loaded, setLoaded] = useState(false);
  const inFlight = useRef(false);
  const unlocked = Object.fromEntries(
    WINDOWS.map((window) => [window, isWindowUnlocked(window, isPro, isRevenueCatConfigured)]),
  ) as Record<TimeOfDay, boolean>;

  useEffect(() => {
    let active = true;
    // Under the reminder lock (SIM-252): re-entering the tab while a switch change waits reads the
    // set that change saves, not the one before it.
    void withReminderLock(getEnabledWindows).then((saved) => {
      if (!active) return;
      setEnabled(saved);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleWindow = useCallback(async (window: TimeOfDay) => {
    // Before the saved set is read, `enabled` is a placeholder: saving from it could turn back on a
    // window the person had switched off.
    if (!loaded || !isWindowUnlocked(window, isPro, isRevenueCatConfigured) || inFlight.current) return;
    inFlight.current = true;
    const previous = enabled;
    const next = { ...enabled, [window]: !enabled[window] };
    setEnabled(next);
    try {
      if (!(await withReminderLock(() => applyWindowChange(next, previous, isPro)))) {
        setEnabled(previous);
        Alert.alert('Couldn’t update reminders', 'Please try again.');
      } else {
        track('reminders_changed', { enabled: next[window], window });
      }
    } finally {
      inFlight.current = false;
    }
  }, [enabled, isPro, loaded]);

  return { enabled, loaded, unlocked, toggleWindow };
}

/**
 * Save `next` and, while nudges are on, schedule it. Resolves false when the change did not take:
 * the saved set is `previous` again, and so is the phone's schedule if a reschedule had started.
 */
async function applyWindowChange(next: EnabledWindows, previous: EnabledWindows, isPro: boolean): Promise<boolean> {
  if (!(await setEnabledWindows(next))) {
    await setEnabledWindows(previous);
    return false;
  }
  if (!(await getNotificationsEnabled())) return true;
  try {
    await rescheduleWindowReminders(filterUnlockedWindows(next, isPro, isRevenueCatConfigured));
    return true;
  } catch {
    // A reschedule cancels everything before it adds, so a failed add can leave the phone with
    // some reminders or none. Put the previous set back.
    await setEnabledWindows(previous);
    await restoreSchedule(previous, isPro);
    return false;
  }
}

async function restoreSchedule(previous: EnabledWindows, isPro: boolean): Promise<void> {
  try {
    await rescheduleWindowReminders(filterUnlockedWindows(previous, isPro, isRevenueCatConfigured));
  } catch (error) {
    // The phone may still be short of reminders. The saved set is `previous`, which the next
    // launch sync or switch tap schedules again; the alert asks for a retry and claims no repair.
    reportHandledError('Reminder schedule not restored', error, { isPro });
  }
}
