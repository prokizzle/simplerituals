import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

function runPreflight(overrides: Record<string, string | undefined>) {
  return spawnSync(process.execPath, ['scripts/production-preflight.mjs'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      EAS_BUILD_PROFILE: 'production',
      EAS_BUILD_PLATFORM: 'ios',
      EXPO_PUBLIC_RC_IOS_KEY: '',
      EXPO_PUBLIC_USE_SUPABASE: 'false',
      ...overrides,
    },
  });
}

describe('production preflight', () => {
  it('blocks an iOS production build without RevenueCat', () => {
    const result = runPreflight({});

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('EXPO_PUBLIC_RC_IOS_KEY is required');
  });

  it('accepts the production Firebase and RevenueCat configuration', () => {
    const result = runPreflight({ EXPO_PUBLIC_RC_IOS_KEY: 'appl_public_sdk_key' });

    expect(result.status).toBe(0);
  });

  it('still rejects the Supabase production backend', () => {
    const result = runPreflight({
      EXPO_PUBLIC_RC_IOS_KEY: 'appl_public_sdk_key',
      EXPO_PUBLIC_USE_SUPABASE: 'true',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Supabase is not production-ready');
  });
});
