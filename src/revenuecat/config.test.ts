import { describe, it, expect, vi, beforeEach } from 'vitest';

const { setLogLevel, configure } = vi.hoisted(() => ({
  setLogLevel: vi.fn(),
  configure: vi.fn(),
}));

vi.mock('react-native-purchases', () => ({
  default: { setLogLevel, configure },
  LOG_LEVEL: { DEBUG: 'DEBUG', WARN: 'WARN' },
}));

vi.mock('react-native', () => ({
  // Resolve the iOS branch so the env-keyed config path is exercised.
  Platform: { select: (opts: Record<string, unknown>) => opts.ios },
}));

describe('configureRevenueCat / isRevenueCatConfigured', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('is unconfigured and no-ops when no key is set (no sandbox fallback)', async () => {
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', '');
    const mod = await import('./config');
    expect(mod.isRevenueCatConfigured).toBe(false);
    expect(mod.configureRevenueCat()).toBe(false);
    expect(configure).not.toHaveBeenCalled();
  });

  it('configures with the key and uses a quiet prod log level', async () => {
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', 'appl_test_123');
    const mod = await import('./config');
    expect(mod.isRevenueCatConfigured).toBe(true);
    expect(mod.configureRevenueCat()).toBe(true);
    expect(configure).toHaveBeenCalledWith({ apiKey: 'appl_test_123' });
    expect(setLogLevel).toHaveBeenCalledWith('WARN'); // __DEV__ is false under test
  });
});
