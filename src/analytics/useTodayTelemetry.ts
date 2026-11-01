import { useEffect, useRef } from 'react';
import type { TimeOfDay } from '../data/rituals';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { useRevenueCat } from '../revenuecat/provider';
import { countDone } from '../store/ritualSelectors';
import { useRitualStore } from '../store/ritualStore';
import { track } from './analytics';
import { isDayComplete } from './dayCompletion';

/**
 * `locked_window_seen` each time a locked part of the day is shown, and `day_completed` when the
 * day turns complete (decision 035).
 *
 * Nothing is sent until the entitlement is known: on a cold start RevenueCat reports `isPro`
 * false until it has logged in, which would show a Pro user's afternoon as locked and judge the
 * day by the morning alone. The first known state is the baseline, so opening the app on a day
 * that is already complete sends nothing. Only a completion counts: the done count must rise,
 * so deleting or parking the last unfinished ritual sends nothing. A toggle just after midnight
 * clears yesterday and completes today in one update, so a new day counts as well.
 */
export function useTodayTelemetry(timeSegment: TimeOfDay, unlocked: boolean): void {
  const { isPro, customerInfo } = useRevenueCat();
  const known = !isRevenueCatConfigured || customerInfo !== null;

  useEffect(() => {
    if (known && !unlocked) track('locked_window_seen', { window: timeSegment });
  }, [known, timeSegment, unlocked]);

  const rituals = useRitualStore((state) => state.rituals);
  const day = useRitualStore((state) => state.completionsDay);
  const complete = known && isDayComplete(rituals, isPro, isRevenueCatConfigured);
  const done = countDone([...rituals.morning, ...rituals.afternoon, ...rituals.evening]);
  const last = useRef<{ day: string | null; complete: boolean; done: number } | null>(null);
  useEffect(() => {
    if (!known) return;
    const previous = last.current;
    last.current = { day, complete, done };
    if (!previous || !complete) return;
    const newDay = previous.day !== day;
    if (newDay || (!previous.complete && done > previous.done)) track('day_completed');
  }, [known, day, complete, done]);
}
