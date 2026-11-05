import type { TimeOfDay } from '../data/rituals';
import type { Pack } from '../data/packs';

/**
 * What a purchase opens. The whole app reads it through the functions below, so changing the
 * policy changes every surface at once (decision 012).
 */
export interface AccessPolicy {
  /** The parts of the day that need the full-day purchase. */
  paidWindows: ReadonlySet<TimeOfDay>;
  /** Whether packs marked `free: false` need the purchase. */
  proPacksLocked: boolean;
}

/** Every part of the day and every pack open to everyone (decision 036, goodparts-je8r). */
export const FREE_FOR_ALL: AccessPolicy = Object.freeze({
  paidWindows: new Set<TimeOfDay>(),
  proPacksLocked: false,
});

/**
 * The 1.0 policy: morning free, afternoon and evening behind the lifetime purchase, along with
 * the packs marked `free: false`. Kept so paid features can come back without rebuilding the
 * gate; nothing that is free today is ever to be locked again (decision 036).
 */
export const FULL_DAY_PAID: AccessPolicy = Object.freeze({
  paidWindows: new Set<TimeOfDay>(['afternoon', 'evening']),
  proPacksLocked: true,
});

/** The policy the app ships with. */
export const ACCESS_POLICY: AccessPolicy = FREE_FOR_ALL;

/**
 * Single source of truth for the time-of-day window gate.
 * A window the policy does not sell is open. A sold window opens with Pro.
 * When RevenueCat is unconfigured, everything opens so a free user
 * is never trapped on a locked window with no way to purchase.
 */
export function isWindowUnlocked(
  window: TimeOfDay,
  isPro: boolean,
  rcConfigured = true,
  policy: AccessPolicy = ACCESS_POLICY,
): boolean {
  return !policy.paidWindows.has(window) || isPro || !rcConfigured;
}

/** Whether the policy sells this pack: the Plus badge and the paywall on switching follow it. */
export function isProPack(pack: Pack, policy: AccessPolicy = ACCESS_POLICY): boolean {
  return policy.proPacksLocked && !pack.free;
}

/** Whether the person may switch to this pack. */
export function isPackUnlocked(pack: Pack, isPro: boolean, policy: AccessPolicy = ACCESS_POLICY): boolean {
  return !isProPack(pack, policy) || isPro;
}

/**
 * Whether the policy sells anything. While it does not, the upgrade card and Restore stay out of
 * Settings: there is nothing to buy and nothing a restore could open.
 */
export function sellsUpgrade(policy: AccessPolicy = ACCESS_POLICY): boolean {
  return policy.paidWindows.size > 0 || policy.proPacksLocked;
}

/** Onboarding's starter packs: never one the policy sells, even to Pro, as in 1.0. */
export function getAvailableOnboardingPacks(
  packs: Pack[],
  enabledWindows: Set<TimeOfDay>,
  isPro: boolean,
  rcConfigured: boolean,
  policy: AccessPolicy = ACCESS_POLICY,
): Pack[] {
  return packs.filter((pack) =>
    !isProPack(pack, policy)
    && enabledWindows.has(pack.tone)
    && isWindowUnlocked(pack.tone, isPro, rcConfigured, policy));
}
