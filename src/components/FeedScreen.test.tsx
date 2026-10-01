import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FeedScreen } from './FeedScreen';

vi.mock('../config/featureFlags', () => ({
  isPacksEnabled: false,
  isStatsEnabled: false,
  isTabBarEnabled: false,
}));
vi.mock('../hooks/useAndroidBackToToday', () => ({
  useAndroidBackToToday: vi.fn(),
}));
vi.mock('./CompletionSyncBanner', () => ({
  CompletionSyncBanner: () => null,
}));
vi.mock('./TodayTab', () => ({
  TodayTab: ({ onOpenSettings }: { onOpenSettings?: () => void }) => (
    <button type="button" aria-label="Open settings" onClick={onOpenSettings}>Today screen</button>
  ),
}));
vi.mock('./SettingsView', () => ({
  SettingsView: ({ onBack }: { onBack?: () => void }) => (
    <button type="button" aria-label="Back to today" onClick={onBack}>Settings screen</button>
  ),
}));
vi.mock('./StatsView', () => ({ StatsView: () => null }));
vi.mock('./PacksView', () => ({ PacksView: () => null }));
vi.mock('./TabBar', () => ({ TabBar: () => null }));

describe('FeedScreen', () => {
  it('renders Today initially', () => {
    render(<FeedScreen />);

    expect(screen.getByText('Today screen')).toBeInTheDocument();
  });

  it('opens Settings and returns to Today', () => {
    render(<FeedScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(screen.getByText('Settings screen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to today' }));
    expect(screen.getByText('Today screen')).toBeInTheDocument();
  });
});
