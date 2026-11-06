import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { Touchable } from '../Touchable';
import { Row, SWITCH_HIT_SLOP, SWITCH_SIZE } from './Row';

// Records the props each Touchable receives, so the switch's hit area and track colour can be
// read; it still renders the real Touchable.
vi.mock('../Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

const IOS_MIN_TARGET = 44;
const ANDROID_MIN_TARGET = 48;

function switchProps() {
  const calls = vi.mocked(Touchable).mock.calls.map(([props]) => props);
  const props = calls.findLast((call) => call.accessibilityRole === 'switch');
  if (!props) throw new Error('no switch rendered');
  return props;
}

describe('Row', () => {
  it('renders its title', () => {
    render(<Row icon="lock" title="Privacy policy" />);
    expect(screen.getByText('Privacy policy')).toBeInTheDocument();
  });

  it('renders detail text when provided', () => {
    render(<Row icon="award" title="Plan" detail="Annual" />);
    expect(screen.getByText('Annual')).toBeInTheDocument();
  });

  it('renders a badge when provided', () => {
    render(<Row icon="award" title="Pro" badge="NEW" />);
    expect(screen.getByText('NEW')).toBeInTheDocument();
  });

  it('renders a switch when the toggle prop is present', () => {
    render(<Row icon="bell" title="Nudges" toggle={false} onToggle={() => {}} />);
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('names the switch after the row it controls', () => {
    render(<Row icon="bell" title="Gentle nudges" toggle={false} onToggle={() => {}} />);
    // The switch has no text of its own, so without a label a screen reader
    // announces "switch, off" without saying what is off.
    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toBeInTheDocument();
  });

  it('names the switch by the title alone, since the toggle branch never renders detail', () => {
    // `detail` is only rendered on the non-toggle branch. Folding it into the
    // switch name would announce text that is nowhere on screen.
    render(<Row icon="bell" title="Gentle nudges" detail="8:00am" toggle onToggle={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Gentle nudges, 8:00am' })).toBeNull();
  });

  it('is one stop for a screen reader: the visible title is hidden, the switch carries it (goodparts-2wl)', () => {
    render(<Row icon="bell" title="Gentle nudges" toggle={false} onToggle={() => {}} />);
    expect(screen.getByText('Gentle nudges')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toBeInTheDocument();
  });

  it('keeps the title readable on a row with no switch', () => {
    render(<Row icon="lock" title="Privacy policy" />);
    expect(screen.getByText('Privacy policy')).not.toHaveAttribute('aria-hidden');
  });

  it('announces the switch state', () => {
    const { unmount } = render(<Row icon="bell" title="Nudges" toggle onToggle={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Nudges' })).toHaveAttribute('aria-checked', 'true');
    unmount();

    render(<Row icon="bell" title="Nudges" toggle={false} onToggle={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Nudges' })).toHaveAttribute('aria-checked', 'false');
  });

  it('calls onToggle when the switch is pressed', () => {
    const onToggle = vi.fn();
    render(<Row icon="bell" title="Nudges" toggle={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Nudges' }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it('gives the switch a hit area of at least 44pt and 48dp', () => {
    render(<Row icon="bell" title="Nudges" toggle={false} onToggle={() => {}} />);
    const { hitSlop } = switchProps();
    expect(hitSlop).toEqual(SWITCH_HIT_SLOP);
    const height = SWITCH_SIZE.height + SWITCH_HIT_SLOP.top + SWITCH_HIT_SLOP.bottom;
    const width = SWITCH_SIZE.width + SWITCH_HIT_SLOP.left + SWITCH_HIT_SLOP.right;
    for (const minimum of [IOS_MIN_TARGET, ANDROID_MIN_TARGET]) {
      expect(height).toBeGreaterThanOrEqual(minimum);
      expect(width).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('draws the off track from the off-state token and the on track from the accent', () => {
    const { unmount } = render(<Row icon="bell" title="Nudges" toggle={false} onToggle={() => {}} />);
    expect(StyleSheet.flatten(switchProps().style)).toMatchObject({
      ...SWITCH_SIZE,
      backgroundColor: Colors.switchTrackOff,
    });
    unmount();

    render(<Row icon="bell" title="Nudges" toggle onToggle={() => {}} />);
    expect(StyleSheet.flatten(switchProps().style)).toMatchObject({ backgroundColor: Colors.accent });
  });

  it('keeps the hit area on a disabled switch', () => {
    render(<Row icon="bell" title="Nudges" toggle={false} disabled onToggle={() => {}} />);
    expect(switchProps()).toMatchObject({ disabled: true, hitSlop: SWITCH_HIT_SLOP });
  });

  it('calls onPress when a non-toggle row is pressed', () => {
    const onPress = vi.fn();
    render(<Row icon="star" title="Rate" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rate' }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('names a pressable row by its title and detail', () => {
    render(<Row icon="award" title="Plan" detail="Annual" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Plan, Annual' })).toBeInTheDocument();
  });

  it('keeps the decorative chevron and icon out of the row name', () => {
    render(<Row icon="star" title="Rate" onPress={() => {}} />);
    // The chevron still renders and must not leak into the announced name. The
    // leading icon is a Feather font glyph now rather than a literal character, so
    // it is asserted by its absence from the accessible name rather than by text.
    expect(screen.getByText('›')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rate' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /›|star/ })).toBeNull();
  });
});
