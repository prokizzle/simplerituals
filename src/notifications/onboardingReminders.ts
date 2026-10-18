import { ensureNotificationPermission, rescheduleWindowReminders, type EnabledWindows } from './scheduler';
import { ALL_WINDOWS_ON, setEnabledWindows, setNotificationsEnabled } from './prefs';
import { withReminderLock } from './reminderLock';

/**
 * Onboarding's "enable reminders" step: asks for permission and, when granted, saves every part
 * of the day as on and schedules `windows`, the ones the person can open (SIM-241).
 *
 * The whole step, permission prompt included, runs under the reminder lock (SIM-252). An
 * entitlement sync that starts while the prompt is open (RevenueCat answering Pro for a person who
 * reinstalled) then waits, reads "nudges on", and widens the schedule; outside the lock it read
 * "off", skipped, and left a Pro person with the free window's reminder until the next sync.
 */
export function enableOnboardingReminders(windows: EnabledWindows): Promise<void> {
  return withReminderLock(async () => {
    const granted = await ensureNotificationPermission();
    if (!granted) {
      await setNotificationsEnabled(false);
      return;
    }
    await setEnabledWindows({ ...ALL_WINDOWS_ON });
    await rescheduleWindowReminders(windows);
    await setNotificationsEnabled(true);
  });
}
