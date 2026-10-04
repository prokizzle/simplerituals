import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const trackPaywallView = vi.hoisted(() => vi.fn());
vi.mock('../revenuecat/purchaseFunnel', () => ({ trackPaywallView }));

// Mock the RevenueCat provider + config so PaywallView renders headless.
const rc = vi.hoisted(() => ({
  restorePurchases: vi.fn(async () => ({ entitlements: { active: {} } })),
}));
vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({
    offerings: [],
    purchasePackage: vi.fn(),
    restorePurchases: rc.restorePurchases,
    reloadOfferings: vi.fn(),
    isReady: true,
  }),
}));
vi.mock('../revenuecat/config', () => ({ ENTITLEMENT_ID: 'Simple Rituals Pro' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { PaywallView } from './PaywallView';

describe('PaywallView contextual copy', () => {
  it('renders a custom headline and subcopy when provided', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" headline="Unlock your full day" subcopy="Open afternoon and evening." />);
    expect(screen.getByText('Unlock your full day')).toBeInTheDocument();
    expect(screen.getByText('Open afternoon and evening.')).toBeInTheDocument();
  });

  it('does not claim auto-renewing subscription in the default legal copy', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    expect(screen.queryByText(/automatically renews/i)).toBeNull();
  });

  it('never renders the retired "Apple ID" wording', () => {
    // Per-platform wording is unit-tested in paywallLegal.test.ts: under the
    // react-native-web alias Platform.OS is 'web', so only the fallback branch
    // is reachable from here. This guards the string regardless of branch.
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    expect(screen.queryByText(/Apple ID/)).toBeNull();
    expect(screen.getByText(/A one-time purchase/)).toBeInTheDocument();
  });
});

const CLOSE_LABEL = 'Close';
const RESTORE_LABEL = 'Restore your lifetime purchase';

describe('PaywallView header accessibility', () => {
  it('names the close control instead of leaving the ✕ glyph as its name', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    const close = screen.getByRole('button', { name: CLOSE_LABEL });
    expect(close).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '✕' })).toBeNull();
  });

  it('dismisses the paywall when the close control is activated', () => {
    const onDismiss = vi.fn();
    render(<PaywallView onDismiss={onDismiss} visible={false} trigger="locked_window" />);
    fireEvent.click(screen.getByRole('button', { name: CLOSE_LABEL }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('names the restore control by what it restores, not just "Restore"', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    expect(screen.getByRole('button', { name: RESTORE_LABEL })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    // the visible word stays untouched — only the announced name is richer
    expect(screen.getByText('Restore')).toBeInTheDocument();
  });

  it('restores purchases when the restore control is activated', () => {
    rc.restorePurchases.mockClear();
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    fireEvent.click(screen.getByRole('button', { name: RESTORE_LABEL }));
    expect(rc.restorePurchases).toHaveBeenCalledTimes(1);
  });

  it('leaves no button on the paid path unnamed or ambiguously named', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual([CLOSE_LABEL, RESTORE_LABEL, 'Retry loading the plans']);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => n && n.length > 0)).toBe(true);
  });

  it('keeps the close and restore controls at least 44pt tall', () => {
    render(<PaywallView onDismiss={vi.fn()} visible={false} trigger="locked_window" />);

    expect(screen.getByRole('button', { name: CLOSE_LABEL })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
    expect(screen.getByRole('button', { name: RESTORE_LABEL })).toHaveStyle('min-height: 44px');
  });

  it('tracks each visible presentation once and resets after dismissal', () => {
    const props = { onDismiss: vi.fn(), trigger: 'settings_card' as const };
    const { rerender } = render(<PaywallView {...props} visible={false} />);
    expect(trackPaywallView).not.toHaveBeenCalled();

    rerender(<PaywallView {...props} visible />);
    rerender(<PaywallView {...props} visible />);
    expect(trackPaywallView).toHaveBeenCalledOnce();
    expect(trackPaywallView).toHaveBeenCalledWith('settings_card');

    rerender(<PaywallView {...props} visible={false} />);
    rerender(<PaywallView {...props} visible />);
    expect(trackPaywallView).toHaveBeenCalledTimes(2);
  });
});
