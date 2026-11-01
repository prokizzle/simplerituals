import type { Ritual, TimeOfDay } from '../data/rituals';
import { isWindowUnlocked } from '../config/windowAccess';
import { isAllClear } from '../haptics/ritualHaptics';
import { countTotal } from '../store/ritualSelectors';

const WINDOWS: readonly TimeOfDay[] = ['morning', 'afternoon', 'evening'];

/**
 * The day is complete when every part of the day the person can open, and that holds a counted
 * ritual, is all clear, and at least one such part exists. Parked ("won't") rituals never count,
 * the same rule as the per-window all-clear.
 */
export function isDayComplete(
  rituals: Readonly<Record<TimeOfDay, Ritual[]>>,
  isPro: boolean,
  rcConfigured: boolean,
): boolean {
  const counted = WINDOWS
    .filter((window) => isWindowUnlocked(window, isPro, rcConfigured))
    .map((window) => rituals[window])
    .filter((list) => countTotal(list) > 0);
  return counted.length > 0 && counted.every(isAllClear);
}
