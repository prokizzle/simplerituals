import { describe, it, expect } from 'vitest';
import {
  shiftDateId,
  buildHeatmap,
  keptStats,
} from './statsUtils';
import type { CompletionStatus } from './dateUtils';

const TODAY = '2026-06-19';
const d = (delta: number) => shiftDateId(TODAY, delta);

function kept(...deltas: number[]): Record<string, CompletionStatus> {
  return Object.fromEntries(deltas.map((x) => [d(x), 'kept']));
}

describe('shiftDateId', () => {
  it('shifts forward and back across month boundaries', () => {
    expect(shiftDateId('2026-06-19', -1)).toBe('2026-06-18');
    expect(shiftDateId('2026-06-01', -1)).toBe('2026-05-31');
    expect(shiftDateId('2026-06-30', 1)).toBe('2026-07-01');
    expect(shiftDateId('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('is identity for delta 0', () => {
    expect(shiftDateId('2026-06-19', 0)).toBe('2026-06-19');
  });
});

describe('buildHeatmap', () => {
  it('returns weeks*7 cells ending today', () => {
    const cells = buildHeatmap({}, TODAY, 5);
    expect(cells).toHaveLength(35);
    expect(cells[cells.length - 1].dateId).toBe(TODAY);
  });

  it('labels today, kept, missed, and unknown correctly', () => {
    const cells = buildHeatmap(kept(-2, 0), TODAY, 1);
    const byId = Object.fromEntries(cells.map((c) => [c.dateId, c.status]));
    expect(byId[TODAY]).toBe('today');
    expect(byId[d(-2)]).toBe('kept');
    expect(byId[d(-1)]).toBe('missed'); // after first activity, no record
    expect(byId[d(-6)]).toBe('unknown'); // before first activity
  });
});

describe('keptStats', () => {
  it('returns zeros for no history', () => {
    expect(keptStats({}, TODAY)).toEqual({ keptDays: 0, totalDays: 0, pct: 0 });
  });

  it('computes pct over the window from first activity to today inclusive', () => {
    // kept on T-2 and T -> 2 kept of 3 elapsed days -> 67%
    expect(keptStats(kept(-2, 0), TODAY)).toEqual({ keptDays: 2, totalDays: 3, pct: 67 });
  });

  it('is 100% when every day since first activity is kept', () => {
    expect(keptStats(kept(-1, 0), TODAY)).toEqual({ keptDays: 2, totalDays: 2, pct: 100 });
  });
});
