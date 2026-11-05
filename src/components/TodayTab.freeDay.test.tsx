import { beforeEach, describe, expect, it, vi } from 'vitest';

// Decision 036 (goodparts-je8r): every part of the day is open to a free user, with RevenueCat
// configured. These run the real window gate; TodayTab.test.tsx pins the dormant paid policy.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { TodayTab } from './TodayTab';

const mocks = vi.hoisted(() => ({
  updateRitual: vi.fn(),
  deleteRitual: vi.fn(),
  addRitual: vi.fn(),
  toggleRitual: vi.fn(),
  isPro: false,
  timeSegment: 'morning',
  addOpen: false,
  welcomeBack: false,
  feedOverrides: {} as Record<string, unknown>,
  ritual: {
    id: 'r1',
    n: 'Morning stretch',
    sub: '',
    t: '07:30',
    tier: 'should' as const,
    done: false,
  },
}));

vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: mocks.isPro }),
}));

vi.mock('../revenuecat/config', () => ({
  isRevenueCatConfigured: true,
}));

vi.mock('../config/featureFlags', () => ({
  isTabBarEnabled: false,
}));

vi.mock('../hooks/useTodayFeed', () => ({
  useTodayFeed: () => ({
    time: {
      label: 'Morning',
      copy: 'A quieter start.',
      greeting: '',
      skyTop: '',
      skyMid: '',
      skyBot: '',
      sun: '',
      sub: '',
    },
    list: [mocks.ritual],
    grouped: {
      must: [],
      should: [mocks.ritual],
      could: [],
      wont: [],
    },
    doneCount: 0,
    totalCount: 1,
    next: mocks.ritual,
    afterNext: undefined,
    welcomeBack: mocks.welcomeBack,
    focus: mocks.ritual,
    timeSegment: mocks.timeSegment,
    setTimeSegment: vi.fn(),
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    daysOpen: false,
    setDaysOpen: vi.fn(),
    addOpen: mocks.addOpen,
    setAddOpen: vi.fn(),
    handleBegin: vi.fn(),
    handleSkip: vi.fn(),
    ...mocks.feedOverrides,
  }),
}));

vi.mock('../store/ritualStore', () => {
  const state = {
    completions: {},
    toggleRitual: mocks.toggleRitual,
    updateRitual: mocks.updateRitual,
    deleteRitual: mocks.deleteRitual,
    addRitual: mocks.addRitual,
  };
  const useRitualStore = (selector?: (value: typeof state) => unknown) =>
    selector ? selector(state) : state;
  useRitualStore.getState = () => state;
  return { useRitualStore };
});

vi.mock('./DaysSheet', () => ({ DaysSheet: () => null }));
// The usage funnel has its own suite (src/analytics); here it is inert.
vi.mock('../analytics/useTodayTelemetry', () => ({ useTodayTelemetry: () => {} }));
vi.mock('./PaywallView', () => ({ PaywallView: () => 'PAYWALL' }));

const WINDOWS = ['morning', 'afternoon', 'evening'] as const;

describe('TodayTab with every part of the day free', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isPro = false;
    mocks.addOpen = false;
    mocks.welcomeBack = false;
    mocks.feedOverrides = {};
  });

  it.each(WINDOWS)('shows the %s rituals, with no lock, padlock or upgrade card', (window) => {
    mocks.timeSegment = window;
    render(<TodayTab />);

    expect(screen.getByRole('button', { name: 'View details for Morning stretch' })).toBeInTheDocument();
    expect(screen.queryByText(/Unlock your full day/)).toBeNull();
    expect(screen.queryByText(/Morning stays free/)).toBeNull();
    expect(screen.queryByRole('button', { name: /locked/ })).toBeNull();
    expect(screen.queryByText('PAYWALL')).toBeNull();
  });

  it.each(WINDOWS)('opens the editor, not the paywall, when adding in the %s', (window) => {
    const setAddOpen = vi.fn();
    mocks.timeSegment = window;
    mocks.feedOverrides = { setAddOpen };
    render(<TodayTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Add new ritual' }));

    expect(setAddOpen).toHaveBeenCalledWith(true);
    expect(screen.queryByText('PAYWALL')).toBeNull();
  });

  it('offers every part of the day in the editor', () => {
    mocks.addOpen = true;
    render(<TodayTab />);

    for (const label of ['Morning window', 'Afternoon window', 'Evening window']) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
    }
  });
});
