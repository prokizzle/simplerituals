export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export type DayStatus = 'kept' | 'missed' | 'today' | 'future' | 'unknown';
export type CompletionStatus = 'kept' | 'missed';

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
