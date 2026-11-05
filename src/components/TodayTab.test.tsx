import { beforeEach, describe, expect, it, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { TodayTab } from './TodayTab';

const mocks = vi.hoisted(() => ({
  updateRitual: vi.fn(),
  deleteRitual: vi.fn(),
  addRitual: vi.fn(),
  toggleRitual: vi.fn(),
  isPro: true,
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

describe('TodayTab ritual CRUD', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isPro = true;
    mocks.timeSegment = 'morning';
    mocks.addOpen = false;
    mocks.welcomeBack = false;
    mocks.feedOverrides = {};
    mocks.addRitual.mockResolvedValue(true);
    mocks.updateRitual.mockResolvedValue(true);
    mocks.deleteRitual.mockResolvedValue(true);
  });

  it('opens the ritual editor when a row is pressed', () => {
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning stretch' }));
    expect(screen.getByText('EDIT RITUAL')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete ritual' })).toBeInTheDocument();
  });

  it('saves edits and a new window through the store', () => {
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning stretch' }));
    fireEvent.change(screen.getByLabelText('Ritual name'), {
      target: { value: 'Evening stretch' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Evening window' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));

    expect(mocks.updateRitual).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({ n: 'Evening stretch', t: '07:30', tier: 'should' }),
      'evening',
    );
  });

  it('confirms and deletes an existing ritual', () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning stretch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete ritual' }));

    const deleteAction = alert.mock.calls[0][2]?.find((button) => button.text === 'Delete');
    deleteAction?.onPress?.();
    expect(mocks.deleteRitual).toHaveBeenCalledWith('r1');
  });

  it('opens the paywall instead of an editor from a locked window', () => {
    mocks.isPro = false;
    mocks.timeSegment = 'afternoon';
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add new ritual' }));
    expect(screen.getByText('PAYWALL')).toBeInTheDocument();
    expect(screen.queryByText('NEW RITUAL')).toBeNull();
  });

  it('keeps the editor saving until a new ritual persists', async () => {
    let resolveAdd!: (saved: boolean) => void;
    mocks.addOpen = true;
    mocks.addRitual.mockReturnValueOnce(new Promise((resolve) => {
      resolveAdd = resolve;
    }));
    render(<TodayTab />);
    fireEvent.change(screen.getByLabelText('Ritual name'), {
      target: { value: 'Drink water' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));
    await waitFor(() => {
      expect(mocks.addRitual).toHaveBeenCalledOnce();
    });
    expect(screen.getByText('Saving…')).toBeInTheDocument();

    resolveAdd(true);
    await waitFor(() => {
      expect(screen.getByText('Save')).toBeInTheDocument();
    });
  });

  it('reports a failed edit and leaves the editor open', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    mocks.updateRitual.mockResolvedValueOnce(false);
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning stretch' }));
    fireEvent.change(screen.getByLabelText('Ritual name'), {
      target: { value: 'Unsaved edit' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));

    await waitFor(() => {
      expect(alert).toHaveBeenCalledWith(
        'Could not save changes',
        'Please check your connection and try again.',
      );
    });
    expect(screen.getByText('EDIT RITUAL')).toBeInTheDocument();
    alert.mockRestore();
  });

  it('reports a failed deletion and leaves the editor open', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    mocks.deleteRitual.mockResolvedValueOnce(false);
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Morning stretch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete ritual' }));
    const deleteAction = alert.mock.calls[0][2]?.find((button) => button.text === 'Delete');

    deleteAction?.onPress?.();

    await waitFor(() => {
      expect(alert).toHaveBeenLastCalledWith(
        'Could not delete ritual',
        'Please check your connection and try again.',
      );
    });
    expect(screen.getByText('EDIT RITUAL')).toBeInTheDocument();
    alert.mockRestore();
  });
});

// SIM-188: after a gap the hero greets, points at one ritual, and every tally goes quiet.
describe('TodayTab welcome back', () => {
  beforeEach(() => {
    mocks.isPro = true;
    mocks.timeSegment = 'morning';
    mocks.addOpen = false;
  });

  it('shows the greeting, the focused ritual and only the complete action', () => {
    mocks.welcomeBack = true;
    render(<TodayTab />);

    const greeting = screen.getByRole('heading', { name: /Welcome back\.\s*Start with one\./ });
    expect(greeting.textContent).not.toMatch(/\d/);
    expect(screen.getAllByText(/Morning stretch/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Complete ritual' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Postpone ritual' })).toBeNull();
    expect(screen.queryByText('NEXT RITUAL')).toBeNull();
    expect(screen.queryByText('/1')).toBeNull();
  });

  it('keeps the normal hero, postpone and tallies otherwise', () => {
    mocks.welcomeBack = false;
    render(<TodayTab />);

    expect(screen.queryByText(/Welcome back/)).toBeNull();
    expect(screen.getByText('NEXT RITUAL')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Postpone ritual' })).toBeInTheDocument();
    expect(screen.getByText('/1')).toBeInTheDocument();
  });
});

describe('TodayTab with nothing to do (SIM-238)', () => {
  const parked = { id: 'p1', n: 'Late scrolling', sub: '', t: '', tier: 'wont' as const, done: false };

  beforeEach(() => {
    mocks.isPro = true;
    mocks.timeSegment = 'morning';
    mocks.addOpen = false;
    mocks.welcomeBack = false;
  });

  it('shows the empty state, not the all-done hero, for an empty window', () => {
    mocks.feedOverrides = {
      list: [], grouped: {}, doneCount: 0, totalCount: 0, next: undefined, focus: undefined,
    };
    render(<TodayTab />);
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.queryByText("YOU'RE THROUGH")).not.toBeInTheDocument();
  });

  it("shows the empty state for a Won't-only window and keeps the parked rituals reachable", () => {
    mocks.feedOverrides = {
      list: [parked], grouped: { wont: [parked] }, doneCount: 0, totalCount: 0, next: undefined, focus: undefined,
    };
    render(<TodayTab />);
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.queryByText("YOU'RE THROUGH")).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View details for Late scrolling' })).toBeInTheDocument();
  });

  it('still shows the all-done hero when every counted ritual is done', () => {
    const done = { ...mocks.ritual, done: true };
    mocks.feedOverrides = {
      list: [done], grouped: { should: [done] }, doneCount: 1, totalCount: 1, next: undefined, focus: undefined,
    };
    render(<TodayTab />);
    expect(screen.getByText("YOU'RE THROUGH")).toBeInTheDocument();
    expect(screen.queryByText('Nothing here yet')).not.toBeInTheDocument();
  });
});
