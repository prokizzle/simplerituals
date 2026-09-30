import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { isAvailableAsync, requestReview, storeUrl, openExternal, restorePurchases } = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(),
  requestReview: vi.fn(),
  storeUrl: vi.fn(),
  openExternal: vi.fn(),
  restorePurchases: vi.fn(),
}));

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('expo-store-review', () => ({ isAvailableAsync, requestReview, storeUrl }));
vi.mock('../../revenuecat/provider', () => ({
  useRevenueCat: () => ({ restorePurchases }),
}));
vi.mock('../../revenuecat/config', () => ({ ENTITLEMENT_ID: 'Simple Rituals Pro' }));
vi.mock('../../config/links', () => ({
  LINKS: {
    privacy: 'https://example.com/privacy',
    terms: 'https://example.com/terms',
    support: 'mailto:support@example.com',
    manageSubscriptions: 'https://example.com/subscriptions',
  },
  openExternal,
}));

import { useSettingsActions } from './useSettingsActions';

describe('settings native actions', () => {
  beforeEach(() => vi.clearAllMocks());

  // SIM-228: the row is a deliberate tap, so it must land on the review form every time.
  // requestReview() is the rationed in-app sheet; iOS silently declines it after a few uses.
  it('opens the App Store write-review page and never the rationed in-app sheet', async () => {
    isAvailableAsync.mockResolvedValue(true);
    storeUrl.mockReturnValue('https://apps.apple.com/us/app/simplerituals/id6762166301');
    const { result } = renderHook(useSettingsActions);
    await act(() => result.current.rate());
    expect(requestReview).not.toHaveBeenCalled();
    expect(openExternal).toHaveBeenCalledWith(
      'https://apps.apple.com/us/app/simplerituals/id6762166301?action=write-review',
      expect.any(String),
    );
  });

  it('explains when no store URL is configured', async () => {
    storeUrl.mockReturnValue(null);
    const { result } = renderHook(useSettingsActions);
    await act(() => result.current.rate());
    expect(openExternal).toHaveBeenCalledWith('', expect.stringMatching(/\S/));
  });
});
