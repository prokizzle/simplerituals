import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { TimeOfDay } from '../data/rituals';
import { CompletionSyncBanner } from './CompletionSyncBanner';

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
});
