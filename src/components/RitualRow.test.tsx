import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CHECK_HIT_SLOP } from './CheckView';
import { RitualRow, ROW_GAP, ROW_PADDING } from './RitualRow';
import { Ritual } from '../data/rituals';

const ritual: Ritual = {
  id: 'r1',
  n: 'Morning walk',
  sub: 'ten slow minutes',
  t: '7:00',
  tier: 'must',
  done: false,
};

const renderRow = (overrides: Partial<Ritual> = {}, handlers: {
  onToggle?: () => void;
  onOpenDetail?: () => void;
} = {}) => render(
  <RitualRow
    ritual={{ ...ritual, ...overrides }}
    isLast={false}
    onToggle={handlers.onToggle ?? vi.fn()}
    onOpenDetail={handlers.onOpenDetail ?? vi.fn()}
  />,
);

describe('RitualRow', () => {
  it('names the ritual on its checkbox so rows are distinguishable', () => {
    renderRow();
    expect(screen.getByRole('checkbox', { name: 'Morning walk' })).toBeInTheDocument();
  });

  it('gives each row a distinct checkbox name', () => {
    renderRow();
    renderRow({ id: 'r2', n: 'Evening wind-down' });
    expect(screen.getByRole('checkbox', { name: 'Morning walk' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Evening wind-down' })).toBeInTheDocument();
  });

  it('reflects the done state on the checkbox', () => {
    renderRow({ done: true });
    expect(screen.getByRole('checkbox', { name: 'Morning walk' }))
      .toHaveAttribute('aria-checked', 'true');
  });

  it('toggles the ritual from its checkbox', () => {
    const onToggle = vi.fn();
    renderRow({}, { onToggle });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Morning walk' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('leaves room in the row for the whole check hit area', () => {
    // A hit slop never reaches past the parent's bounds, and a sibling on top of it wins the
    // touch. So the row's padding has to hold the slop on three sides, and the gap to the detail
    // button has to hold it on the fourth; otherwise CheckView's 48dp is a number, not a target.
    expect(ROW_PADDING.vertical).toBeGreaterThanOrEqual(CHECK_HIT_SLOP.top);
    expect(ROW_PADDING.vertical).toBeGreaterThanOrEqual(CHECK_HIT_SLOP.bottom);
    expect(ROW_PADDING.horizontal).toBeGreaterThanOrEqual(CHECK_HIT_SLOP.left);
    expect(ROW_GAP).toBeGreaterThanOrEqual(CHECK_HIT_SLOP.right);
  });

  it('keeps the detail button separately reachable', () => {
    const onOpenDetail = vi.fn();
    renderRow({}, { onOpenDetail });
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning walk' }));
    expect(onOpenDetail).toHaveBeenCalledTimes(1);
  });
});
