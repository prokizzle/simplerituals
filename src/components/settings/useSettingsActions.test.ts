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

  it('requests an in-app review when SDK 57 reports availability', async () => {
    isAvailableAsync.mockResolvedValue(true);
    const { result } = renderHook(useSettingsActions);
    await act(() => result.current.rate());
    expect(requestReview).toHaveBeenCalledOnce();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('opens the store review URL when the native prompt is unavailable', async () => {
    isAvailableAsync.mockResolvedValue(false);
    storeUrl.mockReturnValue('https://apps.apple.com/app/id1?action=write-review');
    const { result } = renderHook(useSettingsActions);
    await act(() => result.current.rate());
    expect(openExternal).toHaveBeenCalledWith(
      'https://apps.apple.com/app/id1?action=write-review',
      '',
    );
  });
});
