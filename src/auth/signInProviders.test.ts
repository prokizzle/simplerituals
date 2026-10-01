import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ os: 'ios' }));
const google = vi.hoisted(() => ({ configured: false }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return platform.os;
    },
  },
}));
vi.mock('./googleConfig', () => ({
  get isGoogleConfigured() {
    return google.configured;
  },
}));

async function load() {
  const { hasAnySignInProvider } = await import('./signInProviders');
  return hasAnySignInProvider;
}

describe('hasAnySignInProvider', () => {
  beforeEach(() => {
    vi.resetModules();
    platform.os = 'ios';
    google.configured = false;
  });

  it('is true on iOS, where Apple sign-in exists, even without Google', async () => {
    expect(await load()).toBe(true);
  });

  it('is false on Android without a Google client id (anonymous-only launch)', async () => {
    platform.os = 'android';

    expect(await load()).toBe(false);
  });

  it('is true on Android once Google sign-in is configured', async () => {
    platform.os = 'android';
    google.configured = true;

    expect(await load()).toBe(true);
  });
});
