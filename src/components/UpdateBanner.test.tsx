import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { UpdateBanner } from './UpdateBanner';
import { UpdateBannerInsetScope } from './UpdateBannerInsetScope';

const INSETS = { top: 47, right: 0, bottom: 34, left: 0 };

function Probe() {
  const insets = useSafeAreaInsets();
  return <span data-testid="probe">{`${insets.top}/${insets.bottom}`}</span>;
}

describe('UpdateBanner', () => {
  it('says what is on offer', () => {
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(screen.getByText('An update is ready')).toBeInTheDocument();
  });

  it('names the reload control by what it does, not just "Reload now"', () => {
    // The visible label is terse to keep the strip thin; the accessible name
    // has to carry the consequence on its own.
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(
      screen.getByRole('button', { name: 'Reload now to apply the update' }),
    ).toBeInTheDocument();
  });

  it('applies the update when the CTA is pressed', () => {
    const onReload = vi.fn();
    render(<UpdateBanner onReload={onReload} onDismiss={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reload now to apply the update' }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it('dismisses without reloading', () => {
    // Dismiss must never apply the update — the whole point is that the person
    // stays in control of when the runtime restarts.
    const onReload = vi.fn();
    const onDismiss = vi.fn();
    render(<UpdateBanner onReload={onReload} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss update notice' }));
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onReload).not.toHaveBeenCalled();
  });

  it('keeps both actions at least 44pt tall', () => {
    render(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);

    expect(screen.getByRole('button', { name: 'Reload now to apply the update' })).toHaveStyle(
      'min-height: 44px',
    );
    expect(screen.getByRole('button', { name: 'Dismiss update notice' })).toHaveStyle({
      width: '44px',
      height: '44px',
    });
  });

  it('pads by the top inset so it clears the status bar and Dynamic Island', () => {
    // It renders at y=0 in App.tsx, above everything else; without this it sat
    // under the clock.
    render(
      <SafeAreaInsetsContext.Provider value={INSETS}>
        <UpdateBanner onReload={() => {}} onDismiss={() => {}} />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByRole('alert')).toHaveStyle('padding-top: 55px');
  });
});

describe('UpdateBannerInsetScope', () => {
  it('hands the content below an active banner a zero top inset, keeping the rest', () => {
    // The banner has consumed the top inset, so TodayTab's spacer and the
    // onboarding header must not pad for it a second time.
    render(
      <SafeAreaInsetsContext.Provider value={INSETS}>
        <UpdateBannerInsetScope active>
          <Probe />
        </UpdateBannerInsetScope>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('0/34');
  });

  it('leaves the insets alone while no banner shows', () => {
    render(
      <SafeAreaInsetsContext.Provider value={INSETS}>
        <UpdateBannerInsetScope active={false}>
          <Probe />
        </UpdateBannerInsetScope>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('47/34');
  });

  it('wraps everything App.tsx renders under the banner', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'App.tsx'), 'utf8');
    expect(app).toContain('<UpdateBannerInsetScope active={updateReady}>');
  });
});
