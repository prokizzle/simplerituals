import { beforeEach, describe, it, expect, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
import { fireEvent, render, screen } from '@testing-library/react';
import { SettingsView } from './SettingsView';
import { SIGNED_IN_COPY, SIGN_OUT_COPY } from './settings/accountCopy';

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

describe('SettingsView account card', () => {
  const card = { name: 'Create an account or sign in' };

  it('offers account creation to an anonymous user when a provider exists', () => {
    render(<SettingsView />);
    expect(screen.getByRole('button', card)).toBeInTheDocument();
  });

  it('hides account creation when the build has no sign-in provider', () => {
    // Anonymous-only Android: the sheet behind the card would be empty.
    providers.any = false;
    render(<SettingsView />);
    expect(screen.queryByRole('button', card)).toBeNull();
    expect(screen.queryByText('Create an account')).toBeNull();
  });

  it('hides account creation from a user who already linked an account', () => {
    authState.currentUser = { isAnonymous: false, providerData: [{ providerId: 'apple.com' }] };
    render(<SettingsView />);
    expect(screen.queryByRole('button', card)).toBeNull();
  });
});

describe('SettingsView account status and sign out (goodparts-mal)', () => {
  const linked = (providerId: string): FakeUser => ({ isAnonymous: false, providerData: [{ providerId }] });

  it.each([
    ['apple.com', SIGNED_IN_COPY.apple],
    ['google.com', SIGNED_IN_COPY.google],
  ])('tells a %s user which account they are signed in with', (providerId, status) => {
    authState.currentUser = linked(providerId);
    render(<SettingsView />);
    expect(screen.getByText(status)).toBeInTheDocument();
  });

  it('offers a linked user a way to sign out', () => {
    authState.currentUser = linked('apple.com');
    render(<SettingsView />);
    fireEvent.click(screen.getByRole('button', { name: SIGN_OUT_COPY.row }));
    expect(signOutState.confirmSignOut).toHaveBeenCalledTimes(1);
  });

  it('still offers sign-out to a linked user with a provider the app does not name', () => {
    authState.currentUser = linked('password');
    render(<SettingsView />);
    expect(screen.getByText(SIGNED_IN_COPY.other)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SIGN_OUT_COPY.row })).toBeInTheDocument();
  });

  it('shows progress and takes no tap while signing out', () => {
    authState.currentUser = linked('google.com');
    signOutState.busy = true;
    render(<SettingsView />);
    expect(screen.getByText(SIGN_OUT_COPY.busyRow)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SIGN_OUT_COPY.busyRow })).toBeNull();
  });

  it('shows an anonymous user no status and no sign-out, only account creation', () => {
    render(<SettingsView />);
    expect(screen.queryByRole('button', { name: SIGN_OUT_COPY.row })).toBeNull();
    for (const status of Object.values(SIGNED_IN_COPY)) expect(screen.queryByText(status)).toBeNull();
    expect(screen.getByRole('button', { name: 'Create an account or sign in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeInTheDocument();
  });

  it.each([
    ['deleting', () => { deleteState.busy = true; }],
    ['waiting on Google reauthentication', () => { deleteState.googleReauthVisible = true; }],
  ])('takes no sign-out tap while %s', (_label, arrange) => {
    authState.currentUser = linked('google.com');
    arrange();
    render(<SettingsView />);
    expect(screen.queryByRole('button', { name: SIGN_OUT_COPY.row })).toBeNull();
    expect(screen.getByText(SIGN_OUT_COPY.row)).toBeInTheDocument();
  });

  it('takes no delete tap while signing out', () => {
    authState.currentUser = linked('apple.com');
    signOutState.busy = true;
    render(<SettingsView />);
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
    expect(screen.getByText('Delete account')).toBeInTheDocument();
  });

  it('keeps Delete account for a linked user', () => {
    authState.currentUser = linked('apple.com');
    render(<SettingsView />);
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeInTheDocument();
  });
});

describe('SettingsView paywall', () => {
  // Settings can sit inside a page sheet (SettingsSheet) whose safe-area provider reports a
  // zero top inset. The paywall is a full-screen modal over that sheet: left to inherit those
  // insets, its header spacer collapses and Close/Restore land under the status bar (Copilot
  // on #1303). The modal's content measures its own safe area instead.
  it('gives the full-screen paywall its own safe-area measurement', () => {
    render(<SettingsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlock your full day with a one-time purchase' }));
    const paywall = screen.getByText('PAYWALL_VIEW');
    expect(screen.getByTestId('own-safe-area')).toContainElement(paywall);
  });
});

describe('SettingsView footer', () => {
  it('shows the app version', () => {
    render(<SettingsView />);
    // Spaced, matching app.json expo.name and the App Store listing name.
    // A mismatch between the home-screen name and the store name is Guideline 2.3.8.
    expect(screen.getByText('Simple Rituals v1.0.0')).toBeInTheDocument();
    expect(screen.queryByText(/SimpleRituals/)).toBeNull();
  });

  it('does not name the build toolchain', () => {
    // The footer used to read "… · Expo SDK 57", hardcoded with no source of
    // truth — the first SDK bump would have made it silently wrong, and which
    // toolchain built the app is not something a person here has any use for.
    render(<SettingsView />);
    expect(screen.queryByText(/Expo SDK/i)).toBeNull();
  });
});

describe('SettingsView accessibility', () => {
  it('names the premium card CTA by what it unlocks, not by its button text', () => {
    render(<SettingsView />);

    // "Unlock once" alone says nothing about what is unlocked or what it costs.
    expect(
      screen.getByRole('button', { name: 'Unlock your full day with a one-time purchase' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unlock once' })).toBeNull();
  });

  it('exposes the nudges switch by the setting it controls', () => {
    render(<SettingsView />);

    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toHaveAttribute('aria-checked', 'false');
  });

  it('exposes every settings row by name', () => {
    render(<SettingsView />);

    for (const name of [
      'Restore lifetime purchase',
      'Privacy policy',
      'Terms of use',
      'Contact support',
      'Rate Simple Rituals',
      'Delete account',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

});

describe('SettingsView reminders (SIM-241)', () => {
  it('lists the per-window reminder switches under Gentle nudges', () => {
    render(<SettingsView />);
    expect(screen.getByRole('switch', { name: 'Gentle nudges' })).toBeInTheDocument();
    expect(screen.getByText('WINDOW_REMINDER_ROWS')).toBeInTheDocument();
  });
});

describe('SettingsView reminder switches tell the truth (goodparts-hx1)', () => {
  it('disables Gentle nudges until its saved value has loaded', () => {
    nudgesState.loaded = false;
    render(<SettingsView />);
    const nudges = screen.getByRole('switch', { name: 'Gentle nudges' });
    expect(nudges).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(nudges);
    expect(nudgesState.toggleNudges).not.toHaveBeenCalled();
    // The rows hear the same thing, so they show no caption for a placeholder value.
    expect(windowRowsProps.last).toEqual({ nudgesOn: false, nudgesLoaded: false });
  });

  it('enables Gentle nudges once loaded', () => {
    render(<SettingsView />);
    const nudges = screen.getByRole('switch', { name: 'Gentle nudges' });
    expect(nudges).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(nudges);
    expect(nudgesState.toggleNudges).toHaveBeenCalledTimes(1);
  });

  it('tells the window rows whether nudges are on', () => {
    render(<SettingsView />);
    expect(windowRowsProps.last).toEqual({ nudgesOn: false, nudgesLoaded: true });
  });

  it('tells the window rows when nudges are on', () => {
    nudgesState.nudges = true;
    render(<SettingsView />);
    expect(windowRowsProps.last).toEqual({ nudgesOn: true, nudgesLoaded: true });
  });
});
