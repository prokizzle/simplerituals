import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import { HitTarget } from '../../design-tokens/spacing';
import { Typography } from '../../design-tokens/typography';
import { Touchable } from '../Touchable';
import { PremiumCard, UNLOCK_HIT_SLOP } from './PremiumCard';

// Records the props the Unlock Touchable receives so its hit area can be read; it still renders
// the real Touchable.
vi.mock('../Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

function unlockProps() {
  const calls = vi.mocked(Touchable).mock.calls.map(([props]) => props);
  const props = calls.findLast((call) => call.accessibilityRole === 'button');
  if (!props) throw new Error('no button rendered');
  return props;
}

describe('PremiumCard', () => {
  it('opens the paywall from its labelled button', () => {
    const onUnlock = vi.fn();
    render(<PremiumCard onUnlock={onUnlock} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlock your full day with a one-time purchase' }));
    expect(onUnlock).toHaveBeenCalledOnce();
  });

  it('gives the 36pt Unlock pill a hit area of at least 44pt and 48dp', () => {
    // The pill keeps its look: padding 10 around one 16pt caption line is 36pt tall. hitSlop makes
    // up the rest, inside the card's 20pt padding.
    render(<PremiumCard onUnlock={() => {}} />);
    const props = unlockProps();
    expect(props.hitSlop).toEqual(UNLOCK_HIT_SLOP);
    const { paddingVertical } = StyleSheet.flatten(props.style) as { paddingVertical: number };
    const height = paddingVertical * 2 + Typography.captionBold.lineHeight + UNLOCK_HIT_SLOP.top + UNLOCK_HIT_SLOP.bottom;
    expect(height).toBeGreaterThanOrEqual(HitTarget.min);
    expect(height).toBeGreaterThanOrEqual(HitTarget.android);
  });
});
