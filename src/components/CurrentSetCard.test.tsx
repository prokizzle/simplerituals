import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CurrentSetCard } from './CurrentSetCard';
import type { Pack } from '../data/packs';

const pack: Pack = {
  id: 'slow',
  name: 'Slow Morning',
  sub: 'Four small acts before nine.',
  by: 'Ana Lo',
  count: 4,
  free: true,
  tone: 'morning',
  icon: 'slowmorning',
  rituals: [],
};

const label = 'Preview Slow Morning, your current set, 4 rituals by Ana Lo';

describe('CurrentSetCard', () => {
  it('exposes the whole card as one button naming the set, its status and its size', () => {
    render(<CurrentSetCard pack={pack} onPreview={vi.fn()} accent="#C56B4B" />);
    const card = screen.getByRole('button', { name: label });
    expect(card).toHaveAttribute('aria-label', label);
  });

  it('previews the pack when the labelled card is pressed', () => {
    const onPreview = vi.fn();
    render(<CurrentSetCard pack={pack} onPreview={onPreview} accent="#C56B4B" />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(onPreview).toHaveBeenCalledOnce();
  });

  it('rebuilds the label from the pack it is given', () => {
    const other: Pack = { ...pack, name: 'Wind-Down Ritual', by: 'Editorial', count: 5 };
    render(<CurrentSetCard pack={other} onPreview={vi.fn()} accent="#C56B4B" />);
    expect(
      screen.getByRole('button', {
        name: 'Preview Wind-Down Ritual, your current set, 5 rituals by Editorial',
      })
    ).toBeInTheDocument();
  });

  // The badge dot also carries accessibilityElementsHidden / importantForAccessibility="no",
  // which are native-only props that the react-native-web alias drops. What is assertable
  // here is the outcome those props protect: the card announces once, and the decorative
  // "Current" badge never becomes part of the announced name.
  it('announces as a single button rather than as badge and body separately', () => {
    render(<CurrentSetCard pack={pack} onPreview={vi.fn()} accent="#C56B4B" />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Current/ })).toBeNull();
  });
});
