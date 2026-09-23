import { describe, it, expect } from 'vitest';
import { formatDateId, getDayStatus, buildCalendarCells, getTodayDateId } from './dateUtils';

describe('formatDateId', () => {
  it('formats a date as YYYY-MM-DD', () => {
    expect(formatDateId(2026, 5, 11)).toBe('2026-06-11');
  });

  it('pads month and day with leading zero', () => {
    expect(formatDateId(2026, 0, 1)).toBe('2026-01-01');
  });
});

describe('getTodayDateId', () => {
  it('returns YYYY-MM-DD for today', () => {
    const result = getTodayDateId();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('getDayStatus', () => {
  it('returns today for today date', () => {
    const now = new Date();
    const status = getDayStatus(now.getFullYear(), now.getMonth(), now.getDate());
    expect(status).toBe('today');
  });

  it('returns future for a future date', () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const status = getDayStatus(future.getFullYear(), future.getMonth(), future.getDate());
    expect(status).toBe('future');
  });

  it('returns kept when completion data has kept', () => {
    const status = getDayStatus(2026, 4, 28, { '2026-05-28': 'kept' });
    expect(status).toBe('kept');
  });

  it('returns missed when completion data has missed', () => {
    const status = getDayStatus(2026, 4, 30, { '2026-05-30': 'missed' });
    expect(status).toBe('missed');
  });

  it('defaults to unknown for past date with no completion record', () => {
    const status = getDayStatus(2020, 0, 1, {});
    expect(status).toBe('unknown');
  });
});

describe('buildCalendarCells', () => {
  it('starts with correct leading nulls for month', () => {
    // June 2026: June 1 is a Monday (index 0 in Mon-start grid → 0 leading nulls)
    const cells = buildCalendarCells(2026, 5);
    // First non-null should be 1
    const firstDay = cells.find((c) => c !== null);
    expect(firstDay).toBe(1);
  });

  it('contains correct count of days', () => {
    const cells = buildCalendarCells(2026, 5); // June = 30 days
    const days = cells.filter((c) => c !== null);
    expect(days).toHaveLength(30);
  });

  it('includes leading nulls for padding', () => {
    // January 2026: Jan 1 is Thursday (index 3 in Mon-start grid → 3 leading nulls)
    const cells = buildCalendarCells(2026, 0);
    const leadingNulls = cells.slice(0, cells.findIndex((c) => c !== null));
    expect(leadingNulls.every((c) => c === null)).toBe(true);
  });

  it('last cell is last day of month', () => {
    const cells = buildCalendarCells(2026, 1); // Feb 2026 = 28 days
    expect(cells[cells.length - 1]).toBe(28);
  });
});
