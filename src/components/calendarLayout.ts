import { HitTarget, Spacing } from '../design-tokens/spacing';

export const CALENDAR_COLUMNS = 7;
export const CALENDAR_GAP = 4;

/**
 * How far the grid reaches into the sheet's horizontal inset on each side. A 360dp phone leaves
 * 316dp inside a 22dp inset: 45.7dp a column, short of 48dp. 10dp of bleed pays for the row
 * padding and makes it 48dp exactly. The day numbers are centred in their cells, so nothing
 * visibly leaves the text column.
 */
export const CALENDAR_BLEED = 10;

export interface CalendarLayout {
  /** The horizontal hitSlop on each side of a cell. Height comes from the cell's minHeight. */
  readonly slop: number;
  /**
   * The padding at each end of a row. A slop never reaches past its parent, so without it the
   * first and seventh cells would lose their outer slop.
   */
  readonly rowPadding: number;
  /** The layout width of one cell. */
  readonly cellWidth: number;
  /** The touch width of one cell: its box plus the slop on both sides. */
  readonly touchWidth: number;
}

/**
 * The calendar's horizontal sizes for a sheet this wide (the sheet spans the window on the phones
 * Simple Rituals ships to).
 *
 * The slop is half the gap when the cells are wide enough, so neighbours' touch areas meet without
 * overlapping. On a narrower window it grows until each cell's touch width reaches 48dp
 * (`HitTarget.android`), and the row padding grows with it. Neighbours then overlap by the extra;
 * the later sibling takes a touch in the overlap. Seven 48dp columns need 336dp, so a 320dp window
 * cannot reach the target any other way without horizontal scrolling (#1299).
 */
export function calendarLayout(sheetWidth: number): CalendarLayout {
  const gridWidth = sheetWidth - 2 * (Spacing.sheetHorizontalInset - CALENDAR_BLEED);
  const gaps = (CALENDAR_COLUMNS - 1) * CALENDAR_GAP;
  // cellWidth + 2 * slop >= target, with cellWidth = (gridWidth - 2 * slop - gaps) / columns and
  // rowPadding = slop, solved for the slop.
  const needed = (CALENDAR_COLUMNS * HitTarget.android + gaps - gridWidth) / (2 * (CALENDAR_COLUMNS - 1));
  const slop = Math.max(CALENDAR_GAP / 2, needed);
  const cellWidth = (gridWidth - 2 * slop - gaps) / CALENDAR_COLUMNS;
  return { slop, rowPadding: slop, cellWidth, touchWidth: cellWidth + 2 * slop };
}
