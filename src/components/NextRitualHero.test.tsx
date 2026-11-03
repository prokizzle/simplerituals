import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextRitualHero } from './NextRitualHero';
import { Typography } from '../design-tokens/typography';
import { Colors } from '../design-tokens/colors';
import type { Ritual, TimeConfig } from '../data/rituals';

// goodparts-r8o: the hero keeps the one-tap Begin and drops what the list below already shows.
const time: TimeConfig = {
  label: 'Morning',
  sub: '',
  greeting: '',
  skyTop: '',
  skyMid: '',
  skyBot: '',
  sun: '',
  copy: 'A quieter start, held in six small acts.',
};

const ritual: Ritual = { id: 'r1', n: 'Drink a glass of water', sub: '', t: '', tier: 'must', done: false };

function renderHero(nextRitual: Ritual | undefined, done = 1, total = 4) {
  return render(
    <NextRitualHero time={time} done={done} total={total} nextRitual={nextRitual} onBegin={vi.fn()} onSkip={vi.fn()} />,
  );
}

describe('NextRitualHero', () => {
  it('keeps the time label and the N OF M count', () => {
    renderHero(ritual);
    expect(screen.getByText('MORNING')).toBeInTheDocument();
    expect(screen.getByText('OF 4')).toBeInTheDocument();
  });

  it('renders only the eyebrow and the content: no progress dots', () => {
    renderHero(ritual);
    expect(screen.getByTestId('next-ritual-hero').children).toHaveLength(2);
  });

  it('has no Then row: the next-after ritual is the next row of the list', () => {
    renderHero(ritual);
    expect(screen.queryByText('Then')).not.toBeInTheDocument();
  });

  it('keeps Begin and Skip for the next ritual', () => {
    renderHero(ritual);
    expect(screen.getByRole('button', { name: 'Complete ritual' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Postpone ritual' })).toBeInTheDocument();
  });

  it('shows a compact all-done state: the eyebrow and one title3 line, without the time copy', () => {
    renderHero(undefined, 4, 4);
    expect(screen.getByText("YOU'RE THROUGH")).toBeInTheDocument();
    const line = screen.getByText(/All your morning musts/);
    expect(line).toHaveStyle({ fontSize: `${Typography.title3Serif.fontSize}px` });
    // Ink, as the largeTitle was, so the accent full stop still reads.
    expect(line).toHaveStyle({ color: Colors.textPrimary });
    expect(screen.queryByText(time.copy)).not.toBeInTheDocument();
    expect(screen.getByTestId('next-ritual-hero').children).toHaveLength(2);
  });
});
