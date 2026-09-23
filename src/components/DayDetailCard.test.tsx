import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DayDetailCard } from './DayDetailCard';
import type { DayStatus } from '../utils/dateUtils';

const renderStatus = (status: DayStatus) => render(
  <DayDetailCard selected={{ y: 2026, m: 6, d: 24 }} status={status} />,
);

describe('DayDetailCard', () => {
  it.each([
    ['today', 'Today, in motion.', 'The day is still unfolding.'],
    ['kept', 'Kept.', 'You completed at least one ritual.'],
    ['missed', 'A gap here.', 'No ritual was marked complete.'],
    ['future', 'Not yet.', 'This day is still ahead.'],
    ['unknown', 'No record.', 'Nothing was tracked on this day.'],
  ] as const)('shows verified %s copy', (status, heading, copy) => {
    renderStatus(status);
    expect(screen.getByText(heading)).toBeInTheDocument();
    expect(screen.getByText(copy)).toBeInTheDocument();
  });

  it('does not fabricate per-ritual history', () => {
    renderStatus('kept');
    expect(screen.queryByText(/rituals completed/i)).toBeNull();
  });
});
