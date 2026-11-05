import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.hoisted(() => vi.fn());
vi.mock('../analytics/analytics', () => ({ track }));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: (select: (state: unknown) => unknown) => select({ completions: {}, rituals: { morning: [], afternoon: [], evening: [] } }),
}));

import { DaysSheet } from './DaysSheet';

// Both the Today header and Settings' "Your days" row open this sheet, so the sheet counts itself
// (Copilot on #1390): a caller-level count missed the Settings path that ships.
describe('DaysSheet screen_viewed (goodparts-1fnw)', () => {
  beforeEach(() => track.mockClear());

  it('reports the calendar each time it opens, whoever opened it', () => {
    const { rerender } = render(<DaysSheet visible={false} onClose={() => {}} />);
    expect(track).not.toHaveBeenCalled();
    rerender(<DaysSheet visible onClose={() => {}} />);
    expect(track.mock.calls).toEqual([['screen_viewed', { screen: 'calendar' }]]);
  });
});
