import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { windowStartLabel } from '../../data/rituals';
import { NotifyScreen } from './NotifyScreen';

describe('NotifyScreen', () => {
  it('renders the reminders heading and the preview card', () => {
    render(<NotifyScreen />);
    expect(screen.getByText(/Would a gentle reminder help/)).toBeInTheDocument();
    expect(screen.getByText('Morning begins gently.')).toBeInTheDocument();
  });

  it('marks the question as a heading so a screen reader can land on it', () => {
    render(<NotifyScreen />);
    expect(screen.getByRole('heading', { name: /Would a gentle reminder help/ })).toBeInTheDocument();
  });

  it('renders the three nudge time rows', () => {
    render(<NotifyScreen />);
    // Derived from WINDOW_START, never written down here: this screen used to
    // promise 13:00 and 19:30 while the scheduler fired at 12:00 and 19:00.
    expect(screen.getByText(windowStartLabel('morning'))).toBeInTheDocument();
    expect(screen.getByText(windowStartLabel('afternoon'))).toBeInTheDocument();
    expect(screen.getByText(windowStartLabel('evening'))).toBeInTheDocument();
  });

  it('previews only chosen windows and the selected first ritual', () => {
    render(
      <NotifyScreen
        enabledWindows={new Set(['morning'])}
        firstRitualName="Drink tea slowly"
      />,
    );
    expect(screen.getByText(/Drink tea slowly/)).toBeInTheDocument();
    expect(screen.getByText(windowStartLabel('morning'))).toBeInTheDocument();
    expect(screen.queryByText(windowStartLabel('afternoon'))).toBeNull();
    expect(screen.queryByText(windowStartLabel('evening'))).toBeNull();
  });
});

