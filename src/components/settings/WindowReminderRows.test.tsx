import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  toggleWindow: vi.fn(async (..._a: unknown[]) => {}),
  unlocked: { morning: true, afternoon: true, evening: true },
  enabled: { morning: true, afternoon: false, evening: true },
  loaded: true,
}));
vi.mock('../../notifications/useWindowReminders', () => ({
  useWindowReminders: () => ({ enabled: h.enabled, loaded: h.loaded, unlocked: h.unlocked, toggleWindow: h.toggleWindow }),
}));

import { WindowReminderRows } from './WindowReminderRows';

beforeEach(() => {
  vi.clearAllMocks();
  h.unlocked = { morning: true, afternoon: true, evening: true };
  h.loaded = true;
});

describe('WindowReminderRows (SIM-241)', () => {
  it('shows one switch per unlocked part of the day, reflecting what is saved', () => {
    render(<WindowReminderRows />);
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Afternoon reminder' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Evening reminder' })).toHaveAttribute('aria-checked', 'true');
  });

  it('a switch toggles its own window', () => {
    render(<WindowReminderRows />);
    fireEvent.click(screen.getByRole('switch', { name: 'Afternoon reminder' }));
    expect(h.toggleWindow).toHaveBeenCalledWith('afternoon');
  });

  it('a locked part of the day shows as locked, with no switch', () => {
    h.unlocked = { morning: true, afternoon: false, evening: false };
    render(<WindowReminderRows />);
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Afternoon reminder' })).not.toBeInTheDocument();
    expect(screen.getAllByText('LOCKED')).toHaveLength(2);
  });

  it('a locked row offers nothing to tap', () => {
    h.unlocked = { morning: true, afternoon: false, evening: false };
    render(<WindowReminderRows />);
    expect(screen.queryByText('›')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('the switches stay disabled until the saved set has loaded', () => {
    h.loaded = false;
    render(<WindowReminderRows />);
    const evening = screen.getByRole('switch', { name: 'Evening reminder' });
    expect(evening).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(evening);
    expect(h.toggleWindow).not.toHaveBeenCalled();
  });

  it('a loaded switch is enabled', () => {
    render(<WindowReminderRows />);
    expect(screen.getByRole('switch', { name: 'Evening reminder' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});
