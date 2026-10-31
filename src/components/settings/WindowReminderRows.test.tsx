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

const CAPTION = /once Gentle nudges is on/;

beforeEach(() => {
  vi.clearAllMocks();
  h.unlocked = { morning: true, afternoon: true, evening: true };
  h.loaded = true;
});

describe('WindowReminderRows (SIM-241)', () => {
  it('shows one switch per unlocked part of the day, reflecting what is saved', () => {
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Afternoon reminder' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Evening reminder' })).toHaveAttribute('aria-checked', 'true');
  });

  it('a switch toggles its own window', () => {
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    fireEvent.click(screen.getByRole('switch', { name: 'Afternoon reminder' }));
    expect(h.toggleWindow).toHaveBeenCalledWith('afternoon');
  });

  it('a locked part of the day shows as locked, with no switch', () => {
    h.unlocked = { morning: true, afternoon: false, evening: false };
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Afternoon reminder' })).not.toBeInTheDocument();
    expect(screen.getAllByText('LOCKED')).toHaveLength(2);
  });

  it('a locked row offers nothing to tap', () => {
    h.unlocked = { morning: true, afternoon: false, evening: false };
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    expect(screen.queryByText('›')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('the switches stay disabled until the saved set has loaded', () => {
    h.loaded = false;
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    const evening = screen.getByRole('switch', { name: 'Evening reminder' });
    expect(evening).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(evening);
    expect(h.toggleWindow).not.toHaveBeenCalled();
  });

  it('a loaded switch is enabled while nudges are on, with no caption', () => {
    render(<WindowReminderRows nudgesOn nudgesLoaded />);
    expect(screen.getByRole('switch', { name: 'Evening reminder' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText(CAPTION)).not.toBeInTheDocument();
  });
});

describe('WindowReminderRows while gentle nudges are off (goodparts-hx1)', () => {
  it('disables every window switch, so three green switches cannot claim a schedule that does not exist', () => {
    render(<WindowReminderRows nudgesOn={false} nudgesLoaded />);
    for (const name of ['Morning reminder', 'Afternoon reminder', 'Evening reminder']) {
      const row = screen.getByRole('switch', { name });
      expect(row).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(row);
    }
    expect(h.toggleWindow).not.toHaveBeenCalled();
  });

  it('still shows the saved choice, which applies once nudges are on', () => {
    render(<WindowReminderRows nudgesOn={false} nudgesLoaded />);
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Afternoon reminder' })).toHaveAttribute('aria-checked', 'false');
  });

  it('captions the rows as applying once Gentle nudges is on', () => {
    render(<WindowReminderRows nudgesOn={false} nudgesLoaded />);
    expect(screen.getByText(CAPTION)).toBeInTheDocument();
  });

  it('says nothing, and takes no tap, until the master switch has read its saved value', () => {
    // Sentry on #1301: `nudges` starts false, so without this gate everyone saw the caption
    // flash on open, including people whose nudges are on.
    render(<WindowReminderRows nudgesOn={false} nudgesLoaded={false} />);
    expect(screen.queryByText(CAPTION)).not.toBeInTheDocument();
    const morning = screen.getByRole('switch', { name: 'Morning reminder' });
    expect(morning).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(morning);
    expect(h.toggleWindow).not.toHaveBeenCalled();
  });

  it('keeps the caption while a locked part of the day is also shown', () => {
    h.unlocked = { morning: true, afternoon: false, evening: false };
    render(<WindowReminderRows nudgesOn={false} nudgesLoaded />);
    expect(screen.getByText(CAPTION)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('LOCKED')).toHaveLength(2);
  });
});
