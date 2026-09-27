import type { TimeOfDay } from '../../data/rituals';
import { useRitualStore } from '../../store/ritualStore';

export const ONBOARDING_WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

/** True when the store already holds rituals — i.e. a returning user's library. */
export function hasRestoredLibrary(): boolean {
  const { rituals } = useRitualStore.getState();
  return ONBOARDING_WINDOWS.some((window) => rituals[window].length > 0);
}
