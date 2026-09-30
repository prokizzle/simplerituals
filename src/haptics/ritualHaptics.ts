import * as Haptics from 'expo-haptics';
import type { Ritual } from '../data/rituals';
import { countDone, countTotal } from '../store/ritualSelectors';

/** Every ritual that isn't parked ("won't") is done, and there was at least one. */
export function isAllClear(list: Ritual[]): boolean {
  const total = countTotal(list);
  return total > 0 && countDone(list) === total;
}

/**
 * One haptic per check-off tap (SIM-186). The tap that clears the window gets the
 * success notification instead of the selection tick, so it still counts as a
 * single haptic. Rollbacks and failed saves never call this: a completion toggle
 * stays optimistic, and a failed sync only raises the banner.
 */
export function playToggleHaptic(before: Ritual[], after: Ritual[]): void {
  const cleared = !isAllClear(before) && isAllClear(after);
  const played = cleared
    ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : Haptics.selectionAsync();
  // A device without a haptic engine rejects here. Losing the buzz is the whole
  // failure, so there is nothing to report or retry.
  played.catch(() => undefined);
}
