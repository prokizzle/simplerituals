import { beforeEach, describe, it, expect, vi } from 'vitest';

// Decision 036 (goodparts-je8r): nothing is sold, so Settings offers no upgrade and no Restore,
// with RevenueCat configured and no entitlement. These run the real window gate;
// SettingsView.test.tsx pins the dormant paid policy.
import { fireEvent, render, screen } from '@testing-library/react';
import { SettingsView } from './SettingsView';

// SettingsView sits on top of the store, Firebase, RevenueCat and the
// notification scheduler. Mock the edges so the accessibility surface — the
// role/name of every control — can be asserted on its own.
vi.mock('react-native-safe-area-context', async () => {
  const React = await import('react');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    // Marked so a test can see which modal content measures its own safe area.
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'own-safe-area' }, children),
  };
});
vi.mock('../store/ritualStore', () => ({
  useRitualStore: () => ({}),
}));
vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: false, restorePurchases: vi.fn() }),
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true, ENTITLEMENT_ID: 'full_day' }));
type FakeUser = { isAnonymous: boolean; providerData?: { providerId: string }[] };
const authState = vi.hoisted(() => ({ currentUser: null as FakeUser | null }));
vi.mock('../firebase/config', () => ({ auth: authState }));
const providers = vi.hoisted(() => ({ any: true }));
vi.mock('../auth/signInProviders', () => ({
  get hasAnySignInProvider() {
    return providers.any;
  },
}));
vi.mock('../config/links', () => ({ APP_VERSION: '1.0.0' }));
const nudgesState = vi.hoisted(() => ({ nudges: false, loaded: true, toggleNudges: vi.fn() }));
vi.mock('../notifications/useNudgesToggle', () => ({
  useNudgesToggle: () => nudgesState,
}));
// Captures what SettingsView hands the window rows, so the master switch's state can be
// asserted to reach them (goodparts-hx1).
const windowRowsProps = vi.hoisted(() => ({ last: null as { nudgesOn: boolean; nudgesLoaded: boolean } | null }));
vi.mock('./settings/useSettingsActions', () => ({
  useSettingsActions: () => ({
    restore: vi.fn(),
    openPrivacy: vi.fn(),
    openTerms: vi.fn(),
    contactSupport: vi.fn(),
    rate: vi.fn(),
  }),
}));
const deleteState = vi.hoisted(() => ({
  busy: false,
  confirmDelete: vi.fn(),
  googleReauthVisible: false,
  continueWithGoogle: vi.fn(),
  cancelGoogle: vi.fn(),
  handleGoogleError: vi.fn(),
}));
vi.mock('./settings/useDeleteData', () => ({ useDeleteData: () => deleteState }));
const signOutState = vi.hoisted(() => ({ busy: false, confirmSignOut: vi.fn() }));
vi.mock('./settings/useSignOut', () => ({ useSignOut: () => signOutState }));
vi.mock('./PaywallView', () => ({ PaywallView: () => 'PAYWALL_VIEW' }));
vi.mock('./settings/WindowReminderRows', () => ({
  WindowReminderRows: (props: { nudgesOn: boolean; nudgesLoaded: boolean }) => {
    windowRowsProps.last = props;
    return 'WINDOW_REMINDER_ROWS';
  },
}));
vi.mock('./SignInSheet', () => ({ SignInSheet: () => null }));
vi.mock('./GoogleReauthenticationSheet', () => ({ GoogleReauthenticationSheet: () => null }));

beforeEach(() => {
  authState.currentUser = null;
  providers.any = true;
  nudgesState.nudges = false;
  nudgesState.loaded = true;
  nudgesState.toggleNudges.mockClear();
  windowRowsProps.last = null;
  signOutState.busy = false;
  signOutState.confirmSignOut.mockClear();
  deleteState.busy = false;
  deleteState.googleReauthVisible = false;
});

describe('SettingsView with every part of the day free', () => {
  it('shows no upgrade card and no Restore', () => {
    render(<SettingsView />);

    expect(screen.queryByText(/Unlock your full day/)).toBeNull();
    expect(screen.queryByRole('button', { name: /one-time purchase/ })).toBeNull();
    expect(screen.queryByText('Purchases')).toBeNull();
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
  });

  it('keeps the reminders, the rating row and the account rows', () => {
    render(<SettingsView />);

    expect(screen.getByText('WINDOW_REMINDER_ROWS')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rate Simple Rituals/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete account/ })).toBeInTheDocument();
  });

  it('never mounts a paywall that could open', () => {
    render(<SettingsView />);
    expect(screen.queryByText('PAYWALL_VIEW')).toBeNull();
  });
});
