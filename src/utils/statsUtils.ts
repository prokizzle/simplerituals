import { formatDateId, type CompletionStatus, type DayStatus } from './dateUtils';

export type CompletionMap = Record<string, CompletionStatus>;

/** Add (or subtract) whole days to a YYYY-MM-DD id using local-time arithmetic. */
export function shiftDateId(dateId: string, deltaDays: number): string {
  const [y, m, d] = dateId.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatDateId(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/** Earliest dated record (lexicographic min works for zero-padded YYYY-MM-DD). */
function firstRecordedDay(byDate: CompletionMap): string | null {
  const keys = Object.keys(byDate);
  if (keys.length === 0) return null;
  return keys.reduce((min, k) => (k < min ? k : min));
}

export interface HeatmapCell {
  dateId: string;
  status: DayStatus;
}

/** A weeks×7 grid of real day statuses ending today, oldest first. */
export function buildHeatmap(
  byDate: CompletionMap,
  todayId: string,
  weeks = 5,
): HeatmapCell[] {
  const first = firstRecordedDay(byDate);
  const total = weeks * 7;
  const cells: HeatmapCell[] = [];
  for (let i = total - 1; i >= 0; i--) {
    const dateId = shiftDateId(todayId, -i);
    let status: DayStatus;
    if (dateId === todayId) status = 'today';
    else if (byDate[dateId] === 'kept') status = 'kept';
    else if (first && dateId >= first) status = 'missed';
    else status = 'unknown';
    cells.push({ dateId, status });
  }
  return cells;
}

export interface KeptStats {
  keptDays: number;
  totalDays: number;
  pct: number;
}

/** Kept-day count and percentage over the window from first activity to today. */
export function keptStats(byDate: CompletionMap, todayId: string): KeptStats {
  const keptDays = Object.entries(byDate).filter(
    ([id, status]) => status === 'kept' && id <= todayId,
  ).length;
  if (keptDays === 0) return { keptDays: 0, totalDays: 0, pct: 0 };
  const first = firstRecordedDay(byDate)!;
  const [fy, fm, fd] = first.split('-').map(Number);
  const [ty, tm, td] = todayId.split('-').map(Number);
  const msPerDay = 86_400_000;
  const elapsed = Math.round(
    (new Date(ty, tm - 1, td).getTime() - new Date(fy, fm - 1, fd).getTime()) / msPerDay,
  );
  const totalDays = elapsed + 1;
  return { keptDays, totalDays, pct: Math.round((keptDays / totalDays) * 100) };
}
