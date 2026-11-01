import { describe, expect, it } from 'vitest';
import { HitTarget, Spacing } from '../design-tokens/spacing';
import { CALENDAR_BLEED, CALENDAR_COLUMNS, CALENDAR_GAP, calendarLayout } from './calendarLayout';

describe('calendarLayout', () => {
  it('meets 48dp on a 360dp phone with the slop filling half the gap, so neighbours meet', () => {
    const layout = calendarLayout(360);
    expect(layout.slop).toBe(CALENDAR_GAP / 2);
    expect(layout.rowPadding).toBe(layout.slop);
    expect(layout.cellWidth).toBeCloseTo(44);
    expect(layout.touchWidth).toBeCloseTo(HitTarget.android);
  });

  it('keeps the half-gap slop on a 375pt phone, where the cells are wide enough on their own', () => {
    const layout = calendarLayout(375);
    expect(layout.slop).toBe(CALENDAR_GAP / 2);
    expect(layout.touchWidth).toBeGreaterThanOrEqual(HitTarget.android);
    expect(layout.touchWidth).toBeGreaterThanOrEqual(HitTarget.min);
  });

  it('widens the slop in a 320dp window until every cell still reaches 48dp', () => {
    // Seven cells in a 296dp grid are 38.3dp; a 2dp slop leaves them at 42.3dp (Copilot, #1299).
    const layout = calendarLayout(320);
    expect(layout.slop).toBeGreaterThan(CALENDAR_GAP / 2);
    expect(layout.rowPadding).toBe(layout.slop);
    expect(layout.touchWidth).toBeCloseTo(HitTarget.android);
    expect(layout.cellWidth).toBeLessThan(HitTarget.android - 2 * (CALENDAR_GAP / 2));
  });

  it('never lets the touch width fall under 48dp on any window from 320dp up', () => {
    for (let width = 320; width <= 480; width += 1) {
      const layout = calendarLayout(width);
      expect(layout.touchWidth).toBeGreaterThanOrEqual(HitTarget.android - 1e-9);
      expect(layout.slop).toBeGreaterThanOrEqual(CALENDAR_GAP / 2);
      expect(layout.rowPadding).toBe(layout.slop);
    }
  });

  it('lays the seven cells, their gaps and the row padding out to exactly the grid width', () => {
    for (const width of [320, 360, 375, 412]) {
      const layout = calendarLayout(width);
      const gridWidth = width - 2 * (Spacing.sheetHorizontalInset - CALENDAR_BLEED);
      const laidOut = CALENDAR_COLUMNS * layout.cellWidth + (CALENDAR_COLUMNS - 1) * CALENDAR_GAP + 2 * layout.rowPadding;
      expect(laidOut).toBeCloseTo(gridWidth);
    }
  });
});
