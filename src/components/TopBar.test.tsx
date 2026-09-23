import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TopBar } from './TopBar';

const baseProps = {
  timeSegment: 'morning' as const,
  onSegmentChange: vi.fn(),
  onCalendar: vi.fn(),
  onAdd: vi.fn(),
};

describe('TopBar window locks', () => {
  it('shows a lock on afternoon/evening for a free user', () => {
    render(<TopBar {...baseProps} isPro={false} rcConfigured={true} />);
    expect(document.querySelectorAll('[data-icon="lock"]')).toHaveLength(2);
  });

  it('shows no locks when pro', () => {
    render(<TopBar {...baseProps} isPro={true} rcConfigured={true} />);
    expect(document.querySelector('[data-icon="lock"]')).toBeNull();
  });

  it('shows no locks when RevenueCat is unconfigured', () => {
    render(<TopBar {...baseProps} isPro={false} rcConfigured={false} />);
    expect(document.querySelector('[data-icon="lock"]')).toBeNull();
  });

  it('still switches segment when a locked window is tapped', () => {
    const onSegmentChange = vi.fn();
    render(
      <TopBar {...baseProps} onSegmentChange={onSegmentChange} isPro={false} rcConfigured={true} />,
    );
    fireEvent.click(screen.getByLabelText('afternoon segment'));
    expect(onSegmentChange).toHaveBeenCalledWith('afternoon');
  });
});
