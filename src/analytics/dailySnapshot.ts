import type { Ritual, Tier, TimeOfDay } from '../data/rituals';

const WINDOWS: readonly TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const TIERS: readonly Tier[] = ['must', 'should', 'could', 'wont'];

export type SnapshotKey = `${TimeOfDay}_${Tier}`;

/** One count per part of the day and tier: `morning_must`, …, `evening_wont`. */
export const SNAPSHOT_KEYS: readonly SnapshotKey[] = WINDOWS.flatMap((window) =>
  TIERS.map((tier) => `${window}_${tier}` as SnapshotKey),
);

export type DailySnapshotCounts = Record<SnapshotKey, number>;

/** How long ago the install first ran, in coarse buckets so no install stands out by its age. */
export type InstallAgeBucket = '0' | '1-6' | '7-13' | '14-29' | '30-89' | '90+';

/** How many rituals the person keeps in each part of the day and tier. Counts only, never names. */
export function snapshotCounts(rituals: Readonly<Record<TimeOfDay, readonly Ritual[]>>): DailySnapshotCounts {
  const counts = Object.fromEntries(SNAPSHOT_KEYS.map((key) => [key, 0])) as DailySnapshotCounts;
  for (const window of WINDOWS) {
    for (const ritual of rituals[window]) {
      const key = `${window}_${ritual.tier}` as SnapshotKey;
      if (key in counts) counts[key] += 1;
    }
  }
  return counts;
}

export function installAgeBucket(days: number): InstallAgeBucket {
  if (days < 1) return '0';
  if (days < 7) return '1-6';
  if (days < 14) return '7-13';
  if (days < 30) return '14-29';
  if (days < 90) return '30-89';
  return '90+';
}

const DATE_ID = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local midnight of a `YYYY-MM-DD` day id, or null for anything else. */
function dayStart(dayId: string): number | null {
  const match = DATE_ID.exec(dayId);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
}

/** Whole days from `fromDay` to `toDay`; 0 when either is not a day id or the order is reversed. */
export function daysBetween(fromDay: string, toDay: string): number {
  const from = dayStart(fromDay);
  const to = dayStart(toDay);
  if (from === null || to === null || to <= from) return 0;
  // Rounded: a daylight-saving change makes one day 23 or 25 hours long.
  return Math.round((to - from) / 86_400_000);
}

/**
 * The day the install is counted from: the earlier of the day this build first ran and the
 * earliest completion on record. The record covers installs that predate the snapshot, so an
 * existing person is not reported as new on the day they update.
 */
export function installDay(firstSeenDay: string, completionDays: Iterable<string>): string {
  let earliest = firstSeenDay;
  for (const day of completionDays) {
    if (dayStart(day) !== null && day < earliest) earliest = day;
  }
  return earliest;
}
