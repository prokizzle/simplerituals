import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { UpdateBanner } from './UpdateBanner';

describe('UpdateBanner', () => {
  it('says what is on offer', () => {
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(screen.getByText('An update is ready')).toBeInTheDocument();
  });

  it('names the reload control by what it does, not just "Reload now"', () => {
    // The visible label is terse to keep the strip thin; the accessible name
    // has to carry the consequence on its own.
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(
      screen.getByRole('button', { name: 'Reload now to apply the update' }),
    ).toBeInTheDocument();
  });

  it('applies the update when the CTA is pressed', () => {
    const onReload = vi.fn();
    render(<UpdateBanner onReload={onReload} onDismiss={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reload now to apply the update' }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it('dismisses without reloading', () => {
    // Dismiss must never apply the update — the whole point is that the person
    // stays in control of when the runtime restarts.
    const onReload = vi.fn();
    const onDismiss = vi.fn();
    render(<UpdateBanner onReload={onReload} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss update notice' }));
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onReload).not.toHaveBeenCalled();
  });

  it('keeps both actions at least 44pt tall', () => {
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);

    expect(screen.getByRole('button', { name: 'Reload now to apply the update' })).toHaveStyle(
      'min-height: 44px',
    );
    expect(screen.getByRole('button', { name: 'Dismiss update notice' })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
  });
});
