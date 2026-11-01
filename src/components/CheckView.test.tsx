import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HitTarget } from '../design-tokens/spacing';
import { Touchable } from './Touchable';
import { CHECK_HIT_SLOP, CHECK_SIZE, CheckView } from './CheckView';

// Records the props the ring's Touchable receives so its hit area can be read; it still renders
// the real Touchable.
vi.mock('./Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

describe('CheckView', () => {
  it('gives the 26pt ring a hit area of at least 44pt and 48dp', () => {
    // 26 + 2x9 was 44: enough for iOS, 4dp short of Android's 48dp.
    render(<CheckView checked={false} onToggle={vi.fn()} label="Mark Morning walk done" />);
    const calls = vi.mocked(Touchable).mock.calls.map(([props]) => props);
    const props = calls.findLast((call) => call.accessibilityRole === 'checkbox');
    if (!props) throw new Error('no checkbox rendered');
    expect(props.hitSlop).toEqual(CHECK_HIT_SLOP);
    const height = CHECK_SIZE + CHECK_HIT_SLOP.top + CHECK_HIT_SLOP.bottom;
    const width = CHECK_SIZE + CHECK_HIT_SLOP.left + CHECK_HIT_SLOP.right;
    for (const minimum of [HitTarget.min, HitTarget.android]) {
      expect(height).toBeGreaterThanOrEqual(minimum);
      expect(width).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('exposes the caller-supplied label as the checkbox accessible name', () => {
    render(<CheckView checked={false} onToggle={vi.fn()} label="Mark Morning walk done" />);
    expect(screen.getByRole('checkbox', { name: 'Mark Morning walk done' })).toBeInTheDocument();
  });

  it('announces unchecked when the ritual is not done', () => {
    render(<CheckView checked={false} onToggle={vi.fn()} label="Mark Morning walk done" />);
    expect(screen.getByRole('checkbox', { name: 'Mark Morning walk done' }))
      .toHaveAttribute('aria-checked', 'false');
  });

  it('announces checked when the ritual is done', () => {
    render(<CheckView checked onToggle={vi.fn()} label="Mark Morning walk done" />);
    expect(screen.getByRole('checkbox', { name: 'Mark Morning walk done' }))
      .toHaveAttribute('aria-checked', 'true');
  });

  it('toggles when the labelled checkbox is pressed', () => {
    const onToggle = vi.fn();
    render(<CheckView checked={false} onToggle={onToggle} label="Mark Morning walk done" />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Morning walk done' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('carries whatever name the caller gives it, so sibling rings stay distinguishable', () => {
    // `label` is a required prop rather than an optional one: an unlabelled
    // checkbox is the exact defect this control was fixed for, so tsc rejects
    // it at the call site instead of leaving it to review.
    render(<CheckView checked={false} onToggle={vi.fn()} label="Evening wind-down" />);
    expect(screen.getByRole('checkbox', { name: 'Evening wind-down' })).toBeInTheDocument();
  });
});
