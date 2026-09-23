import type { TimeOfDay } from '../data/rituals';
import type { Pack } from '../data/packs';

/**
 * Single source of truth for the time-of-day window gate.
 * Morning is always free. Afternoon/evening require Pro.
 * When RevenueCat is unconfigured, everything opens so a free user
 * is never trapped on a locked window with no way to purchase.
 */
export function isWindowUnlocked(
  window: TimeOfDay,
  isPro: boolean,
  rcConfigured = true,
): boolean {
  return window === 'morning' || isPro || !rcConfigured;
}

export function getAvailableOnboardingPacks(
  packs: Pack[],
  enabledWindows: Set<TimeOfDay>,
  isPro: boolean,
  rcConfigured: boolean,
): Pack[] {
  return packs.filter((pack) =>
    pack.free
    && enabledWindows.has(pack.tone)
    && isWindowUnlocked(pack.tone, isPro, rcConfigured));
}
