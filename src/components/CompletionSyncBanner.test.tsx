import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { TimeOfDay } from '../data/rituals';
import { HitTarget } from '../design-tokens/spacing';
import { Touchable } from './Touchable';
import { CompletionSyncBanner, SYNC_BANNER_CLEARANCE } from './CompletionSyncBanner';

// Records the props the Retry Touchable receives so its hit area can be read; it still renders
// the real Touchable.
vi.mock('./Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

function retryStyle() {
  const calls = vi.mocked(Touchable).mock.calls.map(([props]) => props);
  const props = calls.findLast((call) => call.accessibilityRole === 'button');
  if (!props) throw new Error('no button rendered');
  return StyleSheet.flatten(props.style) as { minHeight: number; minWidth: number };
}

interface BannerState {
  completionSyncError: TimeOfDay | null;
  retryCompletions: () => Promise<void>;
}

const state: BannerState = {
  completionSyncError: null,
  retryCompletions: vi.fn(async () => {}),
};

vi.mock('../store/ritualStore', () => ({
  useRitualStore: <T,>(selector: (s: BannerState) => T): T => selector(state),
}));

describe('CompletionSyncBanner', () => {
  beforeEach(() => {
    state.completionSyncError = null;
    state.retryCompletions = vi.fn(async () => {});
  });

  it('renders nothing when no check-in failed to save', () => {
    state.completionSyncError = null;
    const { container } = render(<CompletionSyncBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names the failed window in the retry label instead of announcing a bare "Retry"', () => {
    state.completionSyncError = 'morning';
    render(<CompletionSyncBanner />);
    const retry = screen.getByRole('button', { name: 'Retry saving your morning check-in' });
    expect(retry).toHaveAttribute('aria-label', 'Retry saving your morning check-in');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('labels each window it can fail on', () => {
    state.completionSyncError = 'evening';
    render(<CompletionSyncBanner />);
    expect(
      screen.getByRole('button', { name: 'Retry saving your evening check-in' })
    ).toBeInTheDocument();
  });

  it('retries the failed check-ins when the labelled button is pressed', () => {
    state.completionSyncError = 'afternoon';
    render(<CompletionSyncBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving your afternoon check-in' }));
    expect(state.retryCompletions).toHaveBeenCalledOnce();
  });

  // accessibilityLiveRegion is Android-only: on iOS the banner used to appear in silence.
  describe('announcement', () => {
    let announce: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    });
    afterEach(() => {
      announce.mockRestore();
    });

    it('speaks the failure and the retry it offers when the banner appears', () => {
      state.completionSyncError = 'morning';
      render(<CompletionSyncBanner />);
      expect(announce).toHaveBeenCalledExactlyOnceWith(
        'Couldn’t save that check-in. Retry saving your morning check-in.',
      );
    });

    it('says nothing while every check-in saved', () => {
      state.completionSyncError = null;
      render(<CompletionSyncBanner />);
      expect(announce).not.toHaveBeenCalled();
    });

    it('speaks again when a different window fails', () => {
      state.completionSyncError = 'morning';
      const { rerender } = render(<CompletionSyncBanner />);
      state.completionSyncError = 'evening';
      rerender(<CompletionSyncBanner />);
      expect(announce).toHaveBeenCalledTimes(2);
      expect(announce).toHaveBeenLastCalledWith(
        'Couldn’t save that check-in. Retry saving your evening check-in.',
      );
    });
  });

  it('sits above the home indicator by the bottom inset', () => {
    // bottom: 28 alone put it on the 34pt indicator.
    state.completionSyncError = 'morning';
    render(
      <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 34, left: 0 }}>
        <CompletionSyncBanner />
      </SafeAreaInsetsContext.Provider>,
    );
    const banner = screen.getByText('Couldn’t save that check-in.').parentElement as HTMLElement;
    expect(banner).toHaveStyle('bottom: 62px');
  });

  it('gives Retry a hit area of at least 44pt and 48dp', () => {
    // Retry was a bare 16pt caption with no style: the Touchable was exactly the size of its text.
    state.completionSyncError = 'morning';
    render(<CompletionSyncBanner />);
    const { minHeight, minWidth } = retryStyle();
    for (const minimum of [HitTarget.min, HitTarget.android]) {
      expect(minHeight).toBeGreaterThanOrEqual(minimum);
      expect(minWidth).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('keeps the taller banner inside the clearance the Today list pads for it', () => {
    // The banner is as tall as Retry now. todayListPaddingBottom pads the list by this clearance,
    // so a Retry taller than the budget would put the banner over the last ritual row again.
    state.completionSyncError = 'morning';
    render(<CompletionSyncBanner />);
    const { minHeight } = retryStyle();
    const banner = screen.getByText('Couldn’t save that check-in.').parentElement as HTMLElement;
    expect(banner).toHaveStyle({ paddingTop: '0px', paddingBottom: '0px' });
    expect(minHeight).toBeLessThanOrEqual(SYNC_BANNER_CLEARANCE - 28 - 12);
  });
});
