import { beforeEach, describe, expect, it, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  track: vi.fn(),
}));

vi.mock('../analytics/analytics', () => ({ track: mocks.track }));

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

vi.mock('../notifications/scheduler', () => ({
  ensureNotificationPermission: vi.fn(),
  rescheduleWindowReminders: vi.fn(),
  // Same contract as the real gate (unit-tested in scheduler.test.ts): morning is always open.
  filterUnlockedWindows: (enabled: Record<string, boolean>, isPro: boolean) =>
    (isPro ? { ...enabled } : { ...enabled, afternoon: false, evening: false }),
}));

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

function focusedHero(): HTMLElement | null {
  const call = focus.later.mock.lastCall as [{ current: HTMLElement | null }] | undefined;
  return call?.[0].current ?? null;
}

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

describe('OnboardingView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.addRitual.mockResolvedValue(true);
    mocks.switchToPack.mockResolvedValue(true);
    mocks.packsEnabled = false;
    mocks.isPro = false;
    mocks.rituals = { morning: [], afternoon: [], evening: [] };
  });

  // switchToPack deletes every ritual outside the chosen pack. On an empty
  // first-run account that is the whole point; over a returning user's restored
  // library it would destroy it.
  describe('starter pack is only applied to an empty account', () => {
    async function completePackPath() {
      mocks.packsEnabled = true;
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      fireEvent.click(screen.getByText('Slow Morning'));
      fireEvent.click(screen.getByText('Use Slow Morning'));
      await screen.findByText(/Slow Morning is ready/);
      fireEvent.click(screen.getByText('This feels right'));
      await screen.findByText(/Would a gentle reminder help/);
      fireEvent.click(screen.getByText('Not now — open Today'));
    }

    it('applies the pack when the account has no rituals', async () => {
      await completePackPath();
      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(mocks.switchToPack).toHaveBeenCalledOnce();
      // "Not now" on the reminder step is a declined ask (goodparts-1fnw).
      expect(mocks.track).toHaveBeenCalledWith('notification_permission', { result: 'skipped' });
    });

    // A pack write that never confirmed used to be indistinguishable from one
    // that landed: onboarding completed and the user never saw the step again.
    it('does not complete onboarding when the pack write is not confirmed', async () => {
      mocks.switchToPack.mockResolvedValue(false);

      await completePackPath();
      await waitFor(() => expect(mocks.switchToPack).toHaveBeenCalledOnce());
      expect(mocks.markOnboardingComplete).not.toHaveBeenCalled();
      expect(mocks.setTimeSegment).not.toHaveBeenCalled();
      // A failed setup is retried; the decline is counted once it saves (Sentry on #1390).
      expect(mocks.track).not.toHaveBeenCalledWith('notification_permission', { result: 'skipped' });
    });

    it('never applies the pack over a restored library', async () => {
      mocks.rituals = {
        morning: [{ id: 'restored-1' }, { id: 'restored-2' }],
        afternoon: [],
        evening: [],
      };

      await completePackPath();
      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(mocks.switchToPack).not.toHaveBeenCalled();
    });
  });

  it('opens a first-ritual form from the custom path', () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    fireEvent.click(screen.getByText('Create one ritual'));
    expect(screen.getByPlaceholderText('Name your ritual')).toBeInTheDocument();
  });

  it('requires an intentional starting-point choice', () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();

    expect(screen.getByRole('button', { name: 'Choose one above' })).toBeDisabled();
  });

  it('lets the user return to the previous step', () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    expect(screen.getByText(/What would make tomorrow feel/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText(/One small ritual/)).toBeInTheDocument();
  });

  // Android system Back used to leave the app mid-setup: the only BackHandler in the app
  // was the feed's. It now mirrors the on-screen Back while there is a step to go back to.
  describe('Android system Back', () => {
    it('falls through to the system on the first step', () => {
      render(<OnboardingView onComplete={vi.fn()} />);
      expect(androidBack.intercept).toBe(false);
    });

    it('returns to the previous step while there is one', () => {
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      expect(screen.getByText(/What would make tomorrow feel/)).toBeInTheDocument();
      expect(androidBack.intercept).toBe(true);

      act(() => androidBack.onBack?.());

      expect(screen.getByText(/One small ritual/)).toBeInTheDocument();
      expect(androidBack.intercept).toBe(false);
    });
  });

  // Focus stayed on the footer button when the step changed, so VoiceOver read its new label
  // and never the question above it.
  describe('screen-reader focus on a step change', () => {
    it('leaves focus alone on the step the flow opens on', () => {
      render(<OnboardingView onComplete={vi.fn()} />);
      expect(screen.getByRole('heading', { name: /One small ritual/ })).toBeInTheDocument();
      expect(focus.later).not.toHaveBeenCalled();
    });

    it('moves focus to the new step’s hero heading going forward and back', () => {
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      expect(focus.later).toHaveBeenCalledOnce();
      expect(focusedHero()).toBe(screen.getByRole('heading', { name: /What would make tomorrow feel/ }));

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(focus.later).toHaveBeenCalledTimes(2);
      expect(focusedHero()).toBe(screen.getByRole('heading', { name: /One small ritual/ }));
    });

    it('moves focus through the preview and reminder heroes too', async () => {
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      createCustomRitual('Water the fern');
      await screen.findByText(/Water the fern is ready/);
      expect(focusedHero()).toBe(screen.getByRole('heading', { name: /Water the fern is ready/ }));

      fireEvent.click(screen.getByText('This feels right'));
      await screen.findByText(/Would a gentle reminder help/);
      expect(focusedHero()).toBe(screen.getByRole('heading', { name: /Would a gentle reminder help/ }));
    });
  });

  it('does not offer packs from locked windows to a free user', () => {
    mocks.packsEnabled = true;
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    expect(screen.getByText('Slow Morning')).toBeInTheDocument();
    expect(screen.queryByText('Deep Work Block')).toBeNull();
    expect(screen.queryByText('After a Hard Year')).toBeNull();
  });

  it('does not offer starter lists while the packs feature is off', () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();

    expect(screen.queryByText('Slow Morning')).toBeNull();
    expect(screen.queryByText('OR START WITH A READY-MADE LIST')).toBeNull();
    expect(screen.getByText('Create one ritual')).toBeInTheDocument();
  });

  it('previews the custom ritual before completing onboarding', async () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    createCustomRitual('Drink tea slowly');

    expect(await screen.findByText('Drink tea slowly')).toBeInTheDocument();
    expect(screen.getByText(/Drink tea slowly is ready/)).toBeInTheDocument();
    expect(screen.getByText(/One ritual will meet you/)).toBeInTheDocument();
  });

  it('keeps the custom ritual label when returning to pack selection', async () => {
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    createCustomRitual('Drink tea slowly');

    await screen.findByText(/Drink tea slowly is ready/);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByText('Continue with my ritual')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Edit Drink tea slowly' })).toBeInTheDocument();
  });

  it('waits for a custom ritual to persist before completing onboarding', async () => {
    let resolveAdd!: (saved: boolean) => void;
    mocks.addRitual.mockReturnValueOnce(new Promise((resolve) => {
      resolveAdd = resolve;
    }));
    render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    createCustomRitual('Drink tea slowly');
    await screen.findByText(/Drink tea slowly is ready/);
    fireEvent.click(screen.getByText('This feels right'));
    await screen.findByText(/Would a gentle reminder help/);

    fireEvent.click(screen.getByText('Not now — open Today'));
    await waitFor(() => {
      expect(mocks.addRitual).toHaveBeenCalledOnce();
    });
    expect(mocks.markOnboardingComplete).not.toHaveBeenCalled();

    resolveAdd(true);
    await waitFor(() => {
      expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce();
    });
  });

  // Two bots flagged this independently. Completion generates a fresh ritual id and
  // can switch packs, so a second run duplicates rather than no-ops — and both
  // terminal buttons stay live across the notification prompt.
  describe('completion cannot run twice', () => {
    async function reachTheNotifyStep() {
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      createCustomRitual('Double Tap Ritual');
      await screen.findByText(/Double Tap Ritual is ready/);
      fireEvent.click(screen.getByText('This feels right'));
      await screen.findByText(/Would a gentle reminder help/);
    }

    it('ignores a second tap on the same button in the same frame', async () => {
      await reachTheNotifyStep();
      const skip = screen.getByRole('button', { name: 'Skip reminders and open Today' });

      // Same frame, before React can re-render and disable anything. A guard held
      // in state rather than a ref would let this one through.
      fireEvent.click(skip);
      fireEvent.click(skip);

      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(mocks.addRitual).toHaveBeenCalledOnce();
    });

    it('ignores the skip button pressed while the allow path is still working', async () => {
      await reachTheNotifyStep();
      let resolveAdd!: (saved: boolean) => void;
      mocks.addRitual.mockReturnValueOnce(new Promise((resolve) => {
        resolveAdd = resolve;
      }));

      fireEvent.click(screen.getByRole('button', { name: 'Allow gentle nudges' }));
      await waitFor(() => expect(mocks.addRitual).toHaveBeenCalledOnce());
      const skip = screen.getByRole('button', { name: 'Skip setup and open Today' });
      expect(skip).toBeDisabled();
      fireEvent.click(skip);
      expect(mocks.markOnboardingComplete).not.toHaveBeenCalled();

      resolveAdd(true);
      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(mocks.addRitual).toHaveBeenCalledOnce();
    });
  });

  // SIM-241: onboarding used to save only the first ritual's window, so a full-day buyer got one
  // reminder a day for good. The window on screen is a preview, not a choice of windows.
  describe('reminder windows', () => {
    const ALL_ON = { morning: true, afternoon: true, evening: true };
    const ONLY_MORNING = { morning: true, afternoon: false, evening: false };

    async function reachTheNotifyStep() {
      render(<OnboardingView onComplete={vi.fn()} />);
      advanceToChoice();
      createCustomRitual('Window Ritual');
      await screen.findByText(/Window Ritual is ready/);
      fireEvent.click(screen.getByText('This feels right'));
      await screen.findByText(/Would a gentle reminder help/);
    }

    it('saves every part of the day as on when reminders are skipped', async () => {
      await reachTheNotifyStep();
      fireEvent.click(screen.getByRole('button', { name: 'Skip reminders and open Today' }));

      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(setEnabledWindows).toHaveBeenCalledWith(ALL_ON);
    });

    it('saves every part of the day but schedules only the morning for a free user', async () => {
      vi.mocked(ensureNotificationPermission).mockResolvedValue(true);
      await reachTheNotifyStep();
      expect(screen.queryByText('Afternoon, a pause')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Allow gentle nudges' }));

      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(setEnabledWindows).toHaveBeenCalledWith(ALL_ON);
      expect(rescheduleWindowReminders).toHaveBeenCalledWith(ONLY_MORNING);
    });

    it('previews and schedules all three for someone who already has the full day', async () => {
      mocks.isPro = true;
      vi.mocked(ensureNotificationPermission).mockResolvedValue(true);
      await reachTheNotifyStep();
      // The preview is what will be scheduled (feature-gentle-reminders), so it lists all three.
      expect(screen.getByText('Afternoon, a pause')).toBeInTheDocument();
      expect(screen.getByText('Wind-down begins')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Allow gentle nudges' }));

      await waitFor(() => expect(mocks.markOnboardingComplete).toHaveBeenCalledOnce());
      expect(rescheduleWindowReminders).toHaveBeenCalledWith(ALL_ON);
    });
  });

  // Sentry flagged the substitution path. Its stated trigger — a Pro *subscription*
  // expiring — cannot happen here (Pro is a lifetime non-consumable), but a transient
  // isPro flip on a RevenueCat refresh reaches the same code.
  it('drops a pack selection that stops being available instead of substituting another', async () => {
    mocks.packsEnabled = true;
    mocks.isPro = true;
    const { rerender } = render(<OnboardingView onComplete={vi.fn()} />);
    advanceToChoice();
    // "Deep Work Block" is free but afternoon-toned. Onboarding only ever offers free
    // packs (getAvailableOnboardingPacks filters on `pack.free`), so a selection can
    // only lapse via the *window* filter — which is what an isPro drop closes.
    fireEvent.click(screen.getByText('Deep Work Block'));
    expect(screen.getByText('Use Deep Work Block')).toBeInTheDocument();

    // The entitlement drops, so the chosen pack leaves the offered list.
    mocks.isPro = false;
    rerender(<OnboardingView onComplete={vi.fn()} />);

    // The step must ask again rather than quietly swapping in a different pack.
    expect(screen.getByText('Choose one above')).toBeInTheDocument();
    expect(mocks.switchToPack).not.toHaveBeenCalled();
  });
});
