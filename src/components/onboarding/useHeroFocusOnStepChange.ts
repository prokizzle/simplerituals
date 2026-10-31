import { type RefObject, useEffect, useRef } from 'react';
import type { Text } from 'react-native';
import { focusAccessibilityLater } from '../../utils/accessibilityFocus';

/**
 * Hands out the ref each onboarding screen puts on its hero heading, and moves screen-reader
 * focus to it whenever `step` changes. The footer button survives a step change, so focus used
 * to stay on it and VoiceOver read its new label, never the question above. Seeded with the
 * opening step: the first screen is read from the top on its own.
 */
export function useHeroFocusOnStepChange(step: number): RefObject<Text | null> {
  const heroRef = useRef<Text>(null);
  const seen = useRef(step);
  useEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    return focusAccessibilityLater(heroRef);
  }, [step]);
  return heroRef;
}
