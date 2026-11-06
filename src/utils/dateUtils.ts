export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export type DayStatus = 'kept' | 'missed' | 'today' | 'future' | 'unknown';
export type CompletionStatus = 'kept' | 'missed';

/**
 * What a screen reader says for each day status (goodparts-2wl): the calendar legend's words
 * (Kept, Missed, Today, No record) and the day card's "Not yet." for a day still ahead.
 */
export const DAY_STATUS_WORDS: Readonly<Record<DayStatus, string>> = Object.freeze({
  kept: 'kept',
  missed: 'missed',
  today: 'today',
  future: 'not yet',
  unknown: 'no record',
});

/** A calendar day as spoken: "Tuesday 28 October, kept". */
export function spokenDayLabel(y: number, m: number, d: number, status: DayStatus): string {
  return `${WEEKDAYS[new Date(y, m, d).getDay()]} ${d} ${MONTHS[m]}, ${DAY_STATUS_WORDS[status]}`;
}

export function formatDateId(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function getTodayDateId(): string {
  const now = new Date();
  return formatDateId(now.getFullYear(), now.getMonth(), now.getDate());
}

export function getDayStatus(
  y: number,
  m: number,
  d: number,
  completionData: Record<string, CompletionStatus> = {},
): DayStatus {
  const ds = formatDateId(y, m, d);
  const today = getTodayDateId();
  if (ds === today) return 'today';
  if (ds > today) return 'future';
  return completionData[ds] ?? 'unknown';
}

export function buildCalendarCells(year: number, month: number): Array<number | null> {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysIn = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let day = 1; day <= daysIn; day++) cells.push(day);
  return cells;
}
