import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CalendarGrid } from './CalendarGrid';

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
  });
  afterEach(() => vi.useRealTimers());

  it('renders one button for each real day cell', () => {
    renderGrid();
    expect(screen.getAllByRole('button')).toHaveLength(4);
  });

  it('exposes today through its accessible status label', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: '2026-07-24: today' })).toBeInTheDocument();
  });

  it('exposes completion status for a selected cell', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: '2026-07-23: missed' })).toBeInTheDocument();
  });

  it('calls onSelect with the pressed day', () => {
    const onSelect = vi.fn();
    renderGrid(onSelect);
    fireEvent.click(screen.getByRole('button', { name: '2026-07-22: kept' }));
    expect(onSelect).toHaveBeenCalledWith(22);
  });

  it('exposes kept, missed, today, and future statuses', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: /22: kept/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /23: missed/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /24: today/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /25: future/ })).toBeInTheDocument();
  });
});
