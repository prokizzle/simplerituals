import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import { HitTarget } from '../design-tokens/spacing';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { CalendarGrid } from './CalendarGrid';
import { calendarLayout } from './calendarLayout';

/**
 * react-native-web reads the window from `document.documentElement.clientWidth`, which jsdom
 * reports as 0, and refreshes it on `resize`. Set a phone's width before rendering.
 */
function setWindowWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', { value: width, configurable: true });
  window.dispatchEvent(new Event('resize'));
}

// Records the props each cell's Touchable receives so its hit area can be read; it still renders
// the real Touchable.
vi.mock('./Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

const renderGrid = (onSelect = vi.fn()) => render(
  <CalendarGrid
    year={2026}
    month={6}
    cells={[null, 22, 23, 24, 25]}
    selected={{ y: 2026, m: 6, d: 23 }}
    onSelect={onSelect}
    completionData={{ '2026-07-22': 'kept', '2026-07-23': 'missed' }}
  />,
);

describe('CalendarGrid', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 24, 12));
    setWindowWidth(360);
  });
  afterEach(() => vi.useRealTimers());

  it('renders one button for each real day cell', () => {
    renderGrid();
    expect(screen.getAllByRole('button')).toHaveLength(4);
  });

  it('exposes today through its accessible status label', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: 'Friday 24 July, today' })).toBeInTheDocument();
  });

  it('exposes completion status for a selected cell', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: 'Thursday 23 July, missed' })).toBeInTheDocument();
  });

  it('speaks each day as weekday, day and month with its status in words (goodparts-2wl)', () => {
    render(
      <CalendarGrid year={2026} month={6} cells={[21, 22, 23, 24, 25]} selected={{ y: 2026, m: 6, d: 24 }} onSelect={vi.fn()} completionData={{ '2026-07-22': 'kept', '2026-07-23': 'missed' }} />,
    );
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Tuesday 21 July, no record',
      'Wednesday 22 July, kept',
      'Thursday 23 July, missed',
      'Friday 24 July, today',
      'Saturday 25 July, not yet',
    ]);
  });

  it('calls onSelect with the pressed day', () => {
    const onSelect = vi.fn();
    renderGrid(onSelect);
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday 22 July, kept' }));
    expect(onSelect).toHaveBeenCalledWith(22);
  });

  /** The props each rendered day cell's Touchable received. */
  const cellProps = () => vi.mocked(Touchable).mock.calls
    .map(([props]) => props)
    .filter((props) => props.accessibilityRole === 'button');

  it('gives every day cell a hit area of at least 44pt and 48dp on a 360dp phone', () => {
    // Cells were 13.5% wide and square: about 42.7dp on a 360dp phone. Height comes from
    // minHeight. Width is the cell plus a slop on each side, derived from the window width
    // (calendarLayout): on a 360dp phone the slop fills half the gap, so neighbours meet without
    // overlapping, and the grid bleeds into the sheet's inset so the cell reaches 48dp.
    vi.mocked(Touchable).mockClear();
    renderGrid();
    const cells = cellProps();
    expect(cells).toHaveLength(4);
    const layout = calendarLayout(360);
    expect(layout.touchWidth).toBeGreaterThanOrEqual(HitTarget.android);
    for (const props of cells) {
      expect(props.hitSlop).toEqual({ top: 0, bottom: 0, left: layout.slop, right: layout.slop });
      const { minHeight } = StyleSheet.flatten(props.style) as { minHeight: number };
      expect(minHeight).toBeGreaterThanOrEqual(HitTarget.min);
      expect(minHeight).toBeGreaterThanOrEqual(HitTarget.android);
    }
  });

  it('widens each cell\'s slop in a 320dp window so its touch width still reaches 48dp', () => {
    // A fixed 2dp slop left a 320dp window's cells at 42.3dp wide (Copilot, #1299). The slop
    // grows with the shortfall, and each row pads its ends by the same amount so the first and
    // seventh cells keep theirs: a slop never reaches past its parent.
    setWindowWidth(320);
    vi.mocked(Touchable).mockClear();
    renderGrid();
    const layout = calendarLayout(320);
    expect(layout.touchWidth).toBeCloseTo(HitTarget.android);
    for (const props of cellProps()) {
      expect(props.hitSlop).toEqual({ top: 0, bottom: 0, left: layout.slop, right: layout.slop });
    }
    const row = screen.getByRole('button', { name: 'Wednesday 22 July, kept' }).parentElement as HTMLElement;
    expect(Number.parseFloat(row.style.paddingLeft)).toBeCloseTo(layout.rowPadding);
    expect(Number.parseFloat(row.style.paddingRight)).toBeCloseTo(layout.rowPadding);
  });

  it('gives every cell the same border width, so today\'s outline moves no column', () => {
    // A border on today's cell alone would inset its number by 1.5 relative to its neighbours.
    // Widths are equal regardless (flex: 1 is a zero basis and boxes are border-box), but the
    // numbers should line up too.
    vi.mocked(Touchable).mockClear();
    renderGrid();
    const styles = vi.mocked(Touchable).mock.calls
      .map(([props]) => props)
      .filter((props) => props.accessibilityRole === 'button')
      .map((props) => StyleSheet.flatten(props.style) as { borderWidth: number; borderColor: string });
    expect(new Set(styles.map((style) => style.borderWidth)).size).toBe(1);
    const today = screen.getByRole('button', { name: 'Friday 24 July, today' });
    expect(today).toHaveStyle({ borderColor: Colors.accent });
    expect(styles.filter((style) => style.borderColor === Colors.transparent)).toHaveLength(3);
  });

  it('lays a whole month out seven cells to a row', () => {
    // Percentage widths plus a gap wrapped the seventh column on narrow screens. Rows of seven
    // flex cells cannot.
    const cells = [null, null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31];
    render(
      <CalendarGrid year={2026} month={6} cells={cells} selected={{ y: 2026, m: 6, d: 1 }} onSelect={vi.fn()} />,
    );
    const first = screen.getByRole('button', { name: /^Wednesday 1 July,/ });
    const rows = (first.parentElement as HTMLElement).parentElement as HTMLElement;
    expect(rows.children).toHaveLength(5);
    for (const row of Array.from(rows.children)) {
      expect(row.children).toHaveLength(7);
    }
  });

  it('exposes kept, missed, today, and future statuses', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: 'Wednesday 22 July, kept' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thursday 23 July, missed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Friday 24 July, today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saturday 25 July, not yet' })).toBeInTheDocument();
  });
});
