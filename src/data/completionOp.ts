import type { TimeOfDay } from './rituals';

/**
 * One completion tap, captured when it was made (SIM-238): mark `ritualId` done (`add`) or not
 * done (`remove`) in `window` on `dayId`. A write applies exactly this change and never a set the
 * device holds, so a completion another device made, or one this device has not loaded, survives.
 */
export interface CompletionChange {
  uid: string;
  dayId: string;
  window: TimeOfDay;
  ritualId: string;
  kind: 'add' | 'remove';
}

/** The window's ids with one change applied, in the order they were completed. */
export function applyChange(ids: readonly string[], change: Pick<CompletionChange, 'ritualId' | 'kind'>): string[] {
  const without = ids.filter((id) => id !== change.ritualId);
  return change.kind === 'add' ? [...without, change.ritualId] : without;
}
