import { vi } from 'vitest';
import type * as WindowAccess from './windowAccess';

/**
 * The window gate under the 1.0 paid policy, for tests of the dormant paywall paths (decision
 * 036). The shipped policy opens everything; these tests keep the paid one working so it can
 * return. Use it as the factory of a module mock:
 *
 *   vi.mock('../config/windowAccess', async () =>
 *     (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
 */
export async function fullDayPaidAccess(): Promise<typeof WindowAccess> {
  const actual = await vi.importActual<typeof WindowAccess>('./windowAccess');
  const paid = actual.FULL_DAY_PAID;
  return {
    ...actual,
    ACCESS_POLICY: paid,
    isWindowUnlocked: (window, isPro, rcConfigured = true, policy = paid) =>
      actual.isWindowUnlocked(window, isPro, rcConfigured, policy),
    isProPack: (pack, policy = paid) => actual.isProPack(pack, policy),
    isPackUnlocked: (pack, isPro, policy = paid) => actual.isPackUnlocked(pack, isPro, policy),
    sellsUpgrade: (policy = paid) => actual.sellsUpgrade(policy),
    getAvailableOnboardingPacks: (packs, enabledWindows, isPro, rcConfigured, policy = paid) =>
      actual.getAvailableOnboardingPacks(packs, enabledWindows, isPro, rcConfigured, policy),
  };
}
