import { SYNC_BANNER_CLEARANCE } from './CompletionSyncBanner';

/** Room the Today list always leaves for the tab bar. */
const TAB_BAR_CLEARANCE = 100;

/**
 * Bottom padding of the Today list. While a failed check-in's banner shows it
 * grows to the bottom inset plus the banner's clearance, so the banner never
 * covers the last ritual row.
 */
export function todayListPaddingBottom(insets: { bottom: number }, syncFailed: boolean): number {
  return Math.max(TAB_BAR_CLEARANCE, syncFailed ? insets.bottom + SYNC_BANNER_CLEARANCE : 0);
}
