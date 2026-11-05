import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TopBar } from './TopBar';

// Decision 036 (goodparts-je8r): the day picker carries no padlock for a free user with
// RevenueCat configured. This runs the real window gate; TopBar.test.tsx pins the paid policy.
describe('TopBar with every part of the day free', () => {
  it('shows no lock and announces no window as locked', () => {
    render(
      <TopBar
        timeSegment="morning"
        onSegmentChange={vi.fn()}
        onCalendar={vi.fn()}
        onAdd={vi.fn()}
        isPro={false}
        rcConfigured={true}
      />,
    );

    expect(document.querySelector('[data-icon="lock"]')).toBeNull();
    for (const window of ['morning', 'afternoon', 'evening']) {
      expect(screen.getByLabelText(`${window} segment`)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText(/locked/)).toBeNull();
  });
});
