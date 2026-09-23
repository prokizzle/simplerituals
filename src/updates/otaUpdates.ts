// Over-the-air update handling via expo-updates.
//
// Policy: fetch silently in the background, then offer the reload — never take
// it. A downloaded bundle applies on the next cold start unless the person taps
// "Reload now" in the banner. Nothing reloads on its own.
//
// The check/fetch half mirrors ~/repos/feeling-mindful/goodparts. The reload
// half follows wafflecamp-mobile, including its hard-won lesson: reloadAsync
// destroys the JS runtime, so anything still in flight has to settle first.
// See ADR 025.
import * as Updates from 'expo-updates';
import { drainCompletionWrites, reopenCompletionWrites } from '../store/completionWriteQueue';

export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export type OTACheckResult = 'disabled' | 'throttled' | 'no-update' | 'fetched' | 'error';

/**
 * Updates are off in development (Metro serves the bundle) and in any build
 * without an update URL.
 *
 * `isDev` is a parameter rather than a direct `__DEV__` read because babel
 * inlines that global at compile time, which would make the production branch
 * unreachable from a test.
 */
export function isOTAEnabled(isDev: boolean = __DEV__): boolean {
  return !isDev && Updates.isEnabled;
}

export function shouldThrottleCheck(
  lastCheckAt: number | null,
  now: number,
  intervalMs: number = UPDATE_CHECK_INTERVAL_MS,
): boolean {
  if (lastCheckAt === null) return false;
  const elapsed = now - lastCheckAt;
  // A backwards clock jump (NTP correction, manual change) makes the delta
  // negative, which would throttle every check until real time caught up.
  // Treat it as "interval elapsed" so updates are never locked out.
  if (elapsed < 0) return false;
  return elapsed < intervalMs;
}

/**
 * Check for an update and download it if one exists. Failures — offline, server
 * unreachable — are swallowed deliberately: the app keeps running the bundle it
 * already has, which is the correct outcome and not worth reporting.
 */
export async function checkAndFetchUpdate(isDev: boolean = __DEV__): Promise<OTACheckResult> {
  if (!isOTAEnabled(isDev)) return 'disabled';
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return 'no-update';
    const fetched = await Updates.fetchUpdateAsync();
    // `isNew` is false for a failed fetch AND for a roll-back-to-embedded
    // directive. Reporting either as 'fetched' would raise the banner offering
    // an update that is not actually sitting there ready to apply — and tapping
    // Reload would restart straight back into the same bundle.
    return fetched.isNew ? 'fetched' : 'no-update';
  } catch {
    return 'error';
  }
}

export interface UpdateCheckRunner {
  run(now?: number): Promise<OTACheckResult>;
}

/**
 * Wraps checkAndFetchUpdate with throttling so repeated foreground events do not
 * hammer the update server — this app is opened briefly and often. The timestamp
 * is captured once per run and used for both the throttle decision and the
 * bookkeeping, so the two can never disagree.
 */
export function createUpdateCheckRunner(
  intervalMs: number = UPDATE_CHECK_INTERVAL_MS,
  isDev: boolean = __DEV__,
): UpdateCheckRunner {
  let lastCheckAt: number | null = null;
  return {
    async run(now: number = Date.now()): Promise<OTACheckResult> {
      if (shouldThrottleCheck(lastCheckAt, now, intervalMs)) return 'throttled';
      lastCheckAt = now;
      return checkAndFetchUpdate(isDev);
    },
  };
}

/**
 * Apply a downloaded update now. Only ever called from an explicit tap.
 *
 * `reloadAsync` tears down the JS runtime. Two things must happen first:
 *
 * 1. Pending completion writes have to settle, or a ritual the person just
 *    ticked off is lost with no trace.
 * 2. Those promises must release before the runtime goes. wafflecamp-mobile hit
 *    `EXC_BAD_ACCESS` here — a JSI-backed promise destructing against a runtime
 *    that no longer existed — and fixed it by flushing the microtask queue after
 *    cancelling. This app has no realtime listeners or React Query, so the write
 *    queue is the whole surface, but the flush is cheap insurance.
 *
 * Returns false if the reload failed, so the caller can leave the banner up
 * rather than pretending something happened.
 */
export async function reloadForUpdate(): Promise<boolean> {
  try {
    await drainCompletionWrites();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await Updates.reloadAsync();
    return true;
  } catch {
    reopenCompletionWrites();
    return false;
  }
}
