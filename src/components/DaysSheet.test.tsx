import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DaysSheet } from './DaysSheet';

vi.mock('../store/ritualStore', () => ({
  useRitualStore: (selector: (state: {
    completions: Record<string, 'kept'>;
  }) => unknown) => selector({ completions: { '2026-07-23': 'kept' } }),
}));

describe('DaysSheet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 24, 12));
  });

  afterEach(() => vi.useRealTimers());

  it('renders the calendar and selected-day detail', () => {
    render(<DaysSheet visible onClose={vi.fn()} />);

    expect(screen.getByText('July 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Friday 24 July, today' })).toBeInTheDocument();
    expect(screen.getByText('Today, in motion.')).toBeInTheDocument();
  });

  it('navigates between months', () => {
    render(<DaysSheet visible onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('June 2026')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('August 2026')).toBeInTheDocument();
  });

  it('updates the detail when a day is selected', () => {
    render(<DaysSheet visible onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Thursday 23 July, kept' }));

    expect(screen.getByText('Kept.')).toBeInTheDocument();
  });

  it('keeps the sheet controls at least 44pt square', () => {
    render(<DaysSheet visible onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Close calendar' })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
    expect(screen.getByRole('button', { name: 'Next month' })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
  });
});
