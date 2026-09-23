import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SettingsView } from './SettingsView';

// SettingsView sits on top of the store, Firebase, RevenueCat and the
// notification scheduler. Mock the edges so the accessibility surface — the
// role/name of every control — can be asserted on its own.
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: () => ({}),
}));
vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: false, restorePurchases: vi.fn() }),
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true, ENTITLEMENT_ID: 'full_day' }));
vi.mock('../firebase/config', () => ({ auth: { currentUser: null } }));
vi.mock('../config/links', () => ({ APP_VERSION: '1.0.0' }));
vi.mock('../notifications/useNudgesToggle', () => ({
  useNudgesToggle: () => ({ nudges: false, toggleNudges: vi.fn() }),
}));
vi.mock('./settings/useSettingsActions', () => ({
  useSettingsActions: () => ({
    restore: vi.fn(),
    openPrivacy: vi.fn(),
    openTerms: vi.fn(),
    contactSupport: vi.fn(),
    rate: vi.fn(),
  }),
}));
vi.mock('./settings/useDeleteData', () => ({
  useDeleteData: () => ({
    busy: false,
    confirmDelete: vi.fn(),
    googleReauthVisible: false,
    continueWithGoogle: vi.fn(),
    cancelGoogle: vi.fn(),
    handleGoogleError: vi.fn(),
  }),
}));
vi.mock('./PaywallView', () => ({ PaywallView: () => null }));
vi.mock('./SignInSheet', () => ({ SignInSheet: () => null }));
vi.mock('./GoogleReauthenticationSheet', () => ({ GoogleReauthenticationSheet: () => null }));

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
