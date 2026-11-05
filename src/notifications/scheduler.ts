import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { TimeOfDay, TIMES, WINDOW_START } from '../data/rituals';
import { isWindowUnlocked } from '../config/windowAccess';
import { track } from '../analytics/analytics';

// Foreground presentation (SDK 57 fields). Reminders are quiet by default.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

// Re-exported so existing importers keep working; defined in data/rituals.ts
// so the onboarding preview and the scheduler cannot drift apart.
export { WINDOW_START };

export type EnabledWindows = Record<TimeOfDay, boolean>;

export interface WindowReminder {
  window: TimeOfDay;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/**
 * Pure: the saved window preferences, minus any window the person cannot open.
 *
 * A local notification fires whether or not the app is running, so schedule time
 * is the only moment this decision can be made. Delegates the per-window question
 * to `isWindowUnlocked` so the gate keeps exactly one definition — see
 * `@context/decisions/026-reminders-never-fire-for-locked-windows.md`.
 *
 * Only ever removes windows. The stored preference is left untouched, so an
 * evening nudge someone asked for before buying starts working the moment they do.
 */
export function filterUnlockedWindows(
  enabled: EnabledWindows,
  isPro: boolean,
  rcConfigured: boolean,
): EnabledWindows {
  return WINDOWS.reduce<EnabledWindows>(
    (acc, w) => ({ ...acc, [w]: enabled[w] && isWindowUnlocked(w, isPro, rcConfigured) }),
    {} as EnabledWindows,
  );
}

/** Pure: the daily reminders to schedule for the enabled windows. */
export function buildWindowReminders(enabled: EnabledWindows): WindowReminder[] {
  return WINDOWS.filter((w) => enabled[w]).map((w) => ({
    window: w,
    hour: WINDOW_START[w].hour,
    minute: WINDOW_START[w].minute,
    title: TIMES[w].label,
    body: TIMES[w].copy,
  }));
}

/**
 * Ensure OS permission, requesting once if it has never been asked.
 *
 * The reminder channel is created first: Android 13+ shows the
 * POST_NOTIFICATIONS prompt only once the app has a notification channel, so
 * asking before the first reschedule would otherwise prompt into nothing.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: false },
  });
  // The answer to the system prompt, sent only when the prompt was shown (decision 035).
  track('notification_permission', { result: requested.granted ? 'granted' : 'denied' });
  return requested.granted;
}

/**
 * Whether the OS allows notifications right now. Reads only, never prompts: it is the check made
 * when someone returns from device settings, and the permission request is made once.
 */
export async function hasNotificationPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Ritual reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/**
 * Replace every scheduled reminder with the current enabled-window set.
 *
 * Serialised, because the body is not atomic: it cancels everything and then
 * adds back one at a time, so two overlapping runs can interleave as
 * cancel/cancel/add/add and leave duplicate daily reminders. The callers are
 * independent by design — the launch sync, an entitlement change and the
 * Settings toggle — so coordinating here is the only place that covers all of
 * them. Follows the queue shape in
 * `@context/knowledge/patterns/keyed-promise-write-queue.md`; a single chain is
 * enough since the OS schedule is one shared resource, not a keyed set.
 */
export function rescheduleWindowReminders(enabled: EnabledWindows): Promise<void> {
  // The `.catch` on the tail is for chaining only, so one failure cannot poison
  // every later reschedule. The promise handed back still rejects for its own
  // caller — useNudgesToggle depends on that to avoid claiming success.
  const next = scheduleChain.catch(() => {}).then(() => applyWindowReminders(enabled));
  scheduleChain = next.catch(() => {});
  return next;
}

let scheduleChain: Promise<void> = Promise.resolve();

async function applyWindowReminders(enabled: EnabledWindows): Promise<void> {
  await ensureAndroidChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of buildWindowReminders(enabled)) {
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: r.hour,
        minute: r.minute,
        channelId: 'reminders',
      },
    });
  }
}

export function cancelAllReminders(): Promise<void> {
  const next = scheduleChain.catch(() => {}).then(() => Notifications.cancelAllScheduledNotificationsAsync());
  scheduleChain = next.catch(() => {});
  return next;
}
