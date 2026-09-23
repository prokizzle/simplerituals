import { describe, it, expect, vi, beforeEach } from 'vitest';

// Flags are module constants computed from Constants.expoConfig.extra.features
// at import. Mock expo-constants per case + resetModules, then dynamic-import —
// the same approach as revenuecat/config.test.ts.
function mockFeatures(features: unknown) {
  vi.doMock('expo-constants', () => ({
    default: { expoConfig: { extra: features === undefined ? {} : { features } } },
  }));
}

describe('featureFlags', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock('expo-constants');
  });

  it('defaults every flag off when extra.features is absent', async () => {
    mockFeatures(undefined);
    const mod = await import('./featureFlags');
    expect(mod.isPacksEnabled).toBe(false);
    expect(mod.isStatsEnabled).toBe(false);
    expect(mod.isTabBarEnabled).toBe(false);
  });

  it('enables only the flags explicitly set to true', async () => {
    mockFeatures({ packs: true, stats: false, tabBar: true });
    const mod = await import('./featureFlags');
    expect(mod.isPacksEnabled).toBe(true);
    expect(mod.isStatsEnabled).toBe(false);
    expect(mod.isTabBarEnabled).toBe(true);
  });

  it('treats truthy-but-not-true values as off (strict equality)', async () => {
    mockFeatures({ packs: 'yes', stats: 1, tabBar: {} });
    const mod = await import('./featureFlags');
    expect(mod.isPacksEnabled).toBe(false);
    expect(mod.isStatsEnabled).toBe(false);
    expect(mod.isTabBarEnabled).toBe(false);
  });
});
