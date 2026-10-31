import { describe, expect, it } from 'vitest';
import { SYNC_BANNER_CLEARANCE } from './CompletionSyncBanner';
import { todayListPaddingBottom } from './todayListPadding';

describe('todayListPaddingBottom', () => {
  it('keeps the list clear of the tab bar when no check-in failed', () => {
    expect(todayListPaddingBottom({ bottom: 34 }, false)).toBe(100);
    expect(todayListPaddingBottom({ bottom: 0 }, false)).toBe(100);
  });

  it('grows by the inset and the banner while the sync banner shows, so the last row stays readable', () => {
    expect(todayListPaddingBottom({ bottom: 34 }, true)).toBe(34 + SYNC_BANNER_CLEARANCE);
  });

  it('never shrinks below the tab-bar clearance', () => {
    expect(todayListPaddingBottom({ bottom: 0 }, true)).toBe(Math.max(100, SYNC_BANNER_CLEARANCE));
  });
});
