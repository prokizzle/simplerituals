import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LockedWindowState } from './LockedWindowState';

describe('LockedWindowState', () => {
  it('renders the window label and copy as a taste', () => {
    render(
      <LockedWindowState windowLabel="Evening" windowCopy="Closing the loops." onUnlock={vi.fn()} />,
    );
    expect(screen.getByText('Evening')).toBeInTheDocument();
    expect(screen.getByText('Closing the loops.')).toBeInTheDocument();
  });

  it('fires onUnlock when the CTA is pressed', () => {
    const onUnlock = vi.fn();
    render(
      <LockedWindowState windowLabel="Evening" windowCopy="Closing the loops." onUnlock={onUnlock} />,
    );
    fireEvent.click(screen.getByText('Unlock your full day'));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });
});
