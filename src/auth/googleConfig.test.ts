import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ os: 'ios' }));

vi.mock('react-native', () => ({
  Platform: {
    select: (values: Record<string, unknown>) => values[platform.os] ?? values.default,
  },
}));

describe('isGoogleConfigured', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    platform.os = 'ios';
  });

  it('requires the current platform client id, not an id for another platform', async () => {
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID', 'android-client');

    const { isGoogleConfigured } = await import('./googleConfig');

    expect(isGoogleConfigured).toBe(false);
  });

  it.each([
    ['ios', 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID'],
    ['android', 'EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID'],
    ['web', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'],
  ])('accepts the configured client id for %s', async (os, key) => {
    platform.os = os;
    vi.stubEnv(key, 'platform-client');

    const { isGoogleConfigured } = await import('./googleConfig');

    expect(isGoogleConfigured).toBe(true);
  });
});
