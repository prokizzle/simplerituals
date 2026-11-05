import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedScreen } from './FeedScreen';

const flags = vi.hoisted(() => ({ tabBar: false }));
vi.mock('../config/featureFlags', () => ({
  isPacksEnabled: false,
  isStatsEnabled: false,
  get isTabBarEnabled() {
    return flags.tabBar;
  },
}));
vi.mock('../hooks/useAndroidBackToToday', () => ({
  useAndroidBackToToday: vi.fn(),
}));
const telemetry = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('../analytics/analytics', () => ({ track: telemetry.track }));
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
vi.mock('./SettingsSheet', () => ({
  SettingsSheet: ({ visible, onClose }: { visible: boolean; onClose: () => void }) =>
    visible ? <button type="button" aria-label="Close settings" onClick={onClose}>Settings sheet</button> : null,
}));
vi.mock('./StatsView', () => ({ StatsView: () => null }));
vi.mock('./PacksView', () => ({ PacksView: () => null }));
vi.mock('./TabBar', () => ({
  TabBar: ({ onSelect }: { onSelect: (tab: 'you') => void }) => (
    <button type="button" aria-label="You tab" onClick={() => onSelect('you')}>Tab bar</button>
  ),
}));

describe('FeedScreen', () => {
  beforeEach(() => {
    flags.tabBar = false;
    vi.clearAllMocks();
  });

  it('reports each screen as it opens, by our name for it (goodparts-1fnw)', () => {
    render(<FeedScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(telemetry.track.mock.calls).toEqual([
      ['screen_viewed', { screen: 'today' }],
      ['screen_viewed', { screen: 'settings' }],
      ['screen_viewed', { screen: 'today' }],
    ]);
  });

  it('renders Today initially', () => {
    render(<FeedScreen />);

    expect(screen.getByText('Today screen')).toBeInTheDocument();
  });

  // Single-page mode (the shipped configuration): Settings is a sheet over Today, so iOS
  // gets a dismiss gesture and Android Back lands on the sheet, instead of a state switch
  // that had no way back but the on-screen chevron.
  it('opens Settings as a sheet over Today and returns to Today when it closes', () => {
    render(<FeedScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(screen.getByText('Settings sheet')).toBeInTheDocument();
    // Today stays mounted beneath the sheet: it is what the sheet recedes over.
    expect(screen.getByText('Today screen')).toBeInTheDocument();
    expect(screen.queryByText('Settings screen')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(screen.queryByText('Settings sheet')).toBeNull();
    expect(screen.getByText('Today screen')).toBeInTheDocument();
  });

  it('keeps Settings as a sibling screen in tab mode', () => {
    flags.tabBar = true;
    render(<FeedScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'You tab' }));
    expect(screen.getByText('Settings screen')).toBeInTheDocument();
    expect(screen.queryByText('Settings sheet')).toBeNull();
    expect(screen.queryByText('Today screen')).toBeNull();
  });
});
