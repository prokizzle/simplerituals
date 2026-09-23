import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CheckView } from './CheckView';

describe('CheckView', () => {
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
