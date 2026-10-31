import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { OnboardingFooter } from './onboarding/OnboardingFooter';

function renderFooter(bottom: number) {
  render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom, left: 0 }}>
      <OnboardingFooter
        step={0}
        totalSteps={4}
        packName="Mornings"
        hasCustomRitual={false}
        canContinue
        busy={false}
        onNext={() => {}}
        onRequestNotifications={() => {}}
        onComplete={() => {}}
      />
    </SafeAreaInsetsContext.Provider>,
  );
  return screen.getByLabelText('Step 1 of 4').parentElement as HTMLElement;
}

describe('OnboardingFooter step dots', () => {
  it('reads as one labelled element rather than four silent dots', () => {
    renderFooter(0);
    const dots = screen.getAllByLabelText(/^Step \d of \d$/);
    expect(dots).toHaveLength(1);
    expect(dots[0]).toHaveAttribute('aria-label', 'Step 1 of 4');
    // The label is static text, not a control: nothing suggests a tap.
    expect(dots[0]).not.toHaveAttribute('role', 'button');
    expect(dots[0].childElementCount).toBe(4);
  });
});

describe('OnboardingFooter bottom padding', () => {
  it('clears a home indicator or 3-button nav bar by the inset plus 8', () => {
    // 34pt home indicator (and Android's 48dp 3-button bar) used to sit on the dots:
    // the footer padded a fixed 38 regardless of the inset.
    expect(renderFooter(34)).toHaveStyle('padding-bottom: 42px');
  });

  it('keeps 14 of padding when there is no inset', () => {
    expect(renderFooter(0)).toHaveStyle('padding-bottom: 14px');
  });
});
