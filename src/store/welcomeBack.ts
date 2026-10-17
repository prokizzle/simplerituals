import type { Ritual } from '../data/rituals';
import type { CompletionMap } from '../utils/statsUtils';
import { findNext } from './ritualSelectors';

/** Days from the last kept day to today at which Today greets the person back (SIM-188). */
export const WELCOME_BACK_GAP_DAYS = 3;

const MS_PER_DAY = 86_400_000;

/** Whole calendar days from `from` to `to` (YYYY-MM-DD). UTC, so a DST shift can't skew it. */
function daysBetween(from: string, to: string): number {
  const utc = (id: string) => {
    const [y, m, d] = id.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / MS_PER_DAY);
}

/**
 * Derived, never stored: nothing is kept today, and the latest kept day before today is
 * WELCOME_BACK_GAP_DAYS or more ago. Someone with no kept day at all is new, not returning.
 */
export function isWelcomeBack(completions: CompletionMap, todayId: string): boolean {
  if (completions[todayId] === 'kept') return false;
  let lastKept: string | null = null;
  for (const [id, status] of Object.entries(completions)) {
    if (status === 'kept' && id < todayId && (lastKept === null || id > lastKept)) lastKept = id;
  }
  return lastKept !== null && daysBetween(lastKept, todayId) >= WELCOME_BACK_GAP_DAYS;
}

/**
 * The first open Must in the window, else the ritual the hero would show anyway. Next follows
 * tier order (SIM-238), so that is exactly the hero's next ritual.
 */
export function pickWelcomeFocus(list: Ritual[]): Ritual | undefined {
  return findNext(list);
}
