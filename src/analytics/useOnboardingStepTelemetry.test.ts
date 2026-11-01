import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('./analytics', () => ({ track }));

import { onboardingStepName, trackOnboardingFinished, useOnboardingStepTelemetry } from './useOnboardingStepTelemetry';

describe('onboarding step telemetry', () => {
  beforeEach(() => {
    track.mockClear();
  });

  it('names the steps in the order the flow renders them', () => {
    expect([0, 1, 2, 3].map(onboardingStepName)).toEqual(['welcome', 'pack', 'done', 'notify']);
    expect(onboardingStepName(4)).toBeNull();
  });

  it('reports each step shown, and the step left behind going forward', () => {
    const { rerender } = renderHook(({ step }) => useOnboardingStepTelemetry(step), { initialProps: { step: 0 } });
    expect(track.mock.calls).toEqual([['onboarding_step_viewed', { step: 'welcome' }]]);

    rerender({ step: 1 });
    expect(track.mock.calls.slice(1)).toEqual([
      ['onboarding_step_completed', { step: 'welcome' }],
      ['onboarding_step_viewed', { step: 'pack' }],
    ]);
  });

  it('completes nothing going Back', () => {
    const { rerender } = renderHook(({ step }) => useOnboardingStepTelemetry(step), { initialProps: { step: 2 } });
    track.mockClear();
    rerender({ step: 1 });
    expect(track.mock.calls).toEqual([['onboarding_step_viewed', { step: 'pack' }]]);
  });

  it('reports the step whose action finished setup', () => {
    trackOnboardingFinished(3);
    trackOnboardingFinished(9);
    expect(track.mock.calls).toEqual([['onboarding_step_completed', { step: 'notify' }]]);
  });
});
