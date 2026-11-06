import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DoneScreen } from './DoneScreen';

describe('DoneScreen', () => {
  it('renders the ready heading and a preview ritual', () => {
    render(<DoneScreen />);
    expect(screen.getByText(/Slow Morning is ready/)).toBeInTheDocument();
    expect(screen.getByText('Glass of water')).toBeInTheDocument();
  });

  it('marks the ready line as a heading so a screen reader can land on it', () => {
    render(<DoneScreen />);
    expect(screen.getByRole('heading', { name: /Slow Morning is ready/ })).toBeInTheDocument();
  });

  it('reads each tier mark as its tier name, not the glyph (goodparts-2wl)', () => {
    render(<DoneScreen preview={{ sourceName: 'your own list', window: 'evening', rituals: [{ n: 'Read one page', sub: '', t: '21:00', tier: 'should' }] }} />);
    expect(screen.getByText('◐')).toHaveAttribute('aria-label', 'Should');
  });

  it('reassures the user that the setup is editable', () => {
    render(<DoneScreen />);
    expect(screen.getByText('Start here. Change anything later.')).toBeInTheDocument();
  });

  it('renders the ritual and window selected during onboarding', () => {
    render(
      <DoneScreen
        preview={{
          sourceName: 'your own list',
          window: 'evening',
          rituals: [
            { n: 'Read one page', sub: '', t: '21:00', tier: 'should' },
          ],
        }}
      />,
    );
    expect(screen.getByText('Read one page')).toBeInTheDocument();
    expect(screen.getByText(/Read one page is ready/)).toBeInTheDocument();
    expect(screen.getByText(/One ritual will meet you/)).toBeInTheDocument();
    expect(screen.getByText(/EVENING/)).toBeInTheDocument();
    expect(screen.queryByText('Glass of water')).toBeNull();
  });
});
