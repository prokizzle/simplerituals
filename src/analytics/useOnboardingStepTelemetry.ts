import { useEffect, useRef } from 'react';
import { track } from './analytics';
import type { OnboardingStep } from './analyticsEvents';

/**
 * Onboarding's steps in the order OnboardingView renders them; its `step` index reads into this.
 * The preview ("done") comes before the reminder prompt, which finishes setup.
 */
export const ONBOARDING_STEPS: readonly OnboardingStep[] = ['welcome', 'pack', 'done', 'notify'];

export function onboardingStepName(index: number): OnboardingStep | null {
  return ONBOARDING_STEPS[index] ?? null;
}

/**
 * `onboarding_step_viewed` each time a step shows, and `onboarding_step_completed` for the step
 * left behind when the flow moves forward. Going Back completes nothing. The step that finishes
 * setup is reported by the flow itself, with `trackOnboardingFinished`.
 */
export function useOnboardingStepTelemetry(step: number): void {
  const previous = useRef<number | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = step;
    const left = before === null ? null : onboardingStepName(before);
    if (left && before !== null && step > before) track('onboarding_step_completed', { step: left });
    const shown = onboardingStepName(step);
    if (shown) track('onboarding_step_viewed', { step: shown });
  }, [step]);
}

/** The step whose action saved the setup: the last completion in the funnel. */
export function trackOnboardingFinished(step: number): void {
  const name = onboardingStepName(step);
  if (name) track('onboarding_step_completed', { step: name });
}
