import { beforeEach, describe, expect, it, vi } from 'vitest';

// Decision 036 (goodparts-je8r): a free user with RevenueCat configured is offered every part of
// the day and every pack, and a new install previews and gets all three reminder times. These run
// the real window gate; OnboardingView.test.tsx pins the dormant paid policy.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OnboardingView } from './OnboardingView';
import { ensureNotificationPermission, rescheduleWindowReminders } from '../notifications/scheduler';
import { setEnabledWindows } from '../notifications/prefs';

const mocks = vi.hoisted(() => ({
  addRitual: vi.fn(),
  initialize: vi.fn(),
  markOnboardingComplete: vi.fn(),
  packsEnabled: false,
  isPro: false,
  setTimeSegment: vi.fn(),
  switchToPack: vi.fn(),
  // Empty by default: a first-run account. Populate to model a returning user
  // whose library was restored by a sign-in.
  rituals: { morning: [], afternoon: [], evening: [] } as Record<string, unknown[]>,
}));

vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: mocks.isPro }),
}));

vi.mock('../revenuecat/config', () => ({
  isRevenueCatConfigured: true,
}));

vi.mock('../config/featureFlags', () => ({
  get isPacksEnabled() {
    return mocks.packsEnabled;
  },
}));

vi.mock('../notifications/scheduler', async () => {
  // The real gate decides, as filterUnlockedWindows does (scheduler.test.ts).
  const { isWindowUnlocked } = await vi.importActual<typeof import('../config/windowAccess')>('../config/windowAccess');
  return {
    ensureNotificationPermission: vi.fn(),
    rescheduleWindowReminders: vi.fn(),
    filterUnlockedWindows: (enabled: Record<'morning' | 'afternoon' | 'evening', boolean>, isPro: boolean, rc: boolean) => ({
      morning: enabled.morning && isWindowUnlocked('morning', isPro, rc),
      afternoon: enabled.afternoon && isWindowUnlocked('afternoon', isPro, rc),
      evening: enabled.evening && isWindowUnlocked('evening', isPro, rc),
    }),
  };
});

vi.mock('../notifications/prefs', () => ({
  setNotificationsEnabled: vi.fn(),
  setEnabledWindows: vi.fn(),
  windowSetToRecord: vi.fn(),
  ALL_WINDOWS_ON: { morning: true, afternoon: true, evening: true },
}));

vi.mock('../utils/onboardingStorage', () => ({
  markOnboardingComplete: mocks.markOnboardingComplete,
}));

vi.mock('../store/ritualStore', () => ({
  useRitualStore: {
    getState: () => ({
      uid: 'test-user',
      rituals: mocks.rituals,
      initialize: mocks.initialize,
      switchToPack: mocks.switchToPack,
      addRitual: mocks.addRitual,
      setTimeSegment: mocks.setTimeSegment,
    }),
  },
}));

vi.mock('./SignInSheet', () => ({ SignInSheet: () => null }));

// Android system Back. The hook is a BackHandler subscription with no render output, so
// capture what onboarding hands it and drive the press from the test.
const androidBack = vi.hoisted(() => ({ intercept: false, onBack: null as (() => void) | null }));
vi.mock('../hooks/useAndroidBack', () => ({
  useAndroidBack: (intercept: boolean, onBack: () => void) => {
    androidBack.intercept = intercept;
    androidBack.onBack = onBack;
  },
}));

// react-native-web's findNodeHandle throws, so the focus move is asserted at the helper's
// boundary: what matters here is that the ref it receives points at the new step's hero.
const focus = vi.hoisted(() => ({
  later: vi.fn(() => () => {}),
}));
vi.mock('../utils/accessibilityFocus', () => ({
  focusAccessibilityLater: focus.later,
}));

function advanceToChoice() {
  fireEvent.click(screen.getByText('Begin with one ritual'));
}

function createCustomRitual(name: string) {
  fireEvent.click(screen.getByText('Create one ritual'));
  fireEvent.change(screen.getByLabelText('Ritual name'), {
    target: { value: name },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));
}

describe('OnboardingView with every part of the day free', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.addRitual.mockResolvedValue(true);
    mocks.switchToPack.mockResolvedValue(true);
    mocks.packsEnabled = true;
    mocks.isPro = false;
    mocks.rituals = { morning: [], afternoon: [], evening: [] };
  });

  it('offers every pack, in every part of the day, the ones marked free: false included', () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();

    for (const name of ['Slow Morning', 'Deep Work Block', 'After a Hard Year', 'Wind-Down Ritual', "A Founder's Day"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it('previews and schedules all three reminder times', async () => {
    mocks.packsEnabled = false;
    vi.mocked(ensureNotificationPermission).mockResolvedValue(true);
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    createCustomRitual('Window Ritual');
    await screen.findByText(/Window Ritual is ready/);
    fireEvent.click(screen.getByText('This feels right'));
    await screen.findByText(/Would a gentle reminder help/);

    expect(screen.getByText('Afternoon, a pause')).toBeInTheDocument();
    expect(screen.getByText('Wind-down begins')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Allow gentle nudges' }));

    const ALL_ON = { morning: true, afternoon: true, evening: true };
    await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
    expect(setEnabledWindows).toHaveBeenCalledWith(ALL_ON);
    expect(rescheduleWindowReminders).toHaveBeenCalledWith(ALL_ON);
  });

  it.each([
    ['skipping setup', 'Skip setup and open Today'],
  ])('saves every part of the day as on when %s', async (_how, label) => {
    render(<OnboardingView onComplete={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: label }));

    await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
    expect(setEnabledWindows).toHaveBeenCalledWith({ morning: true, afternoon: true, evening: true });
  });
});
