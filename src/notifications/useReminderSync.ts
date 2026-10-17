import { useEffect } from 'react';
import { rescheduleWindowReminders, filterUnlockedWindows } from './scheduler';
import { getNotificationsEnabled, getEnabledWindows } from './prefs';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { reportHandledError } from '../utils/reportHandledError';
import { withReminderLock } from './reminderLock';

/**
 * Single owner of the invariant: while nudges are on, the reminders actually
 * scheduled are the saved windows intersected with the windows the person can
 * open. Runs on launch and again whenever entitlement changes.
 *
 * This lives at the app root, inside `RevenueCatProvider`, for a reason. The
 * launch sync used to sit in `App.tsx` *outside* the provider, so it had no
 * access to `isPro` and re-scheduled every saved window on every cold start —
 * which silently undid the entitlement gate for free users on the next launch.
 * Anything that re-applies the saved preference has to be able to see
 * entitlement, so it has to be mounted under the provider.
 *
 * `rescheduleWindowReminders` cancels everything before re-adding, so running
 * this more than once is idempotent rather than additive. On a cold start
 * `isPro` is false until RevenueCat resolves, so the first pass may schedule
 * only the morning window and the second widens it — that ordering is
 * deliberate: it can under-schedule briefly, never over-schedule.
 */
export function useReminderSync(): void {
  const { isPro } = useRevenueCat();

  useEffect(() => {
    let active = true;
    // Under the shared reminder lock, so a sync that reads "nudges on" cannot reschedule after the
    // master switch's cancel (withReminderLock).
    withReminderLock(async () => {
      if (!(await getNotificationsEnabled())) return;
      const windows = filterUnlockedWindows(
        await getEnabledWindows(),
        isPro,
        isRevenueCatConfigured,
      );
      if (active) await rescheduleWindowReminders(windows);
    }).catch((e) => {
      // Silent to the person by design — nothing here was initiated by a tap.
      // But it must not vanish: the toggle still reads "on" while the schedule
      // is stale, and only a deliberate toggle would repair it.
      reportHandledError('Reminder sync failed', e, { isPro });
    });
    return () => {
      active = false;
    };
  }, [isPro]);
}
