import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PostHog from 'posthog-react-native';
import { configureAnalytics, resetAnalyticsForTests, track } from './analytics';

// The EAS Update channel this build was made for; undefined, as in a test run, is development.
const updates = vi.hoisted(() => ({ channel: undefined as string | undefined }));
vi.mock('expo-updates', () => ({
  get channel() {
    return updates.channel;
  },
}));

const PostHogMock = vi.mocked(PostHog);

function lastClient(): { capture: ReturnType<typeof vi.fn> } {
  const instance = PostHogMock.mock.instances.at(-1);
  if (!instance) throw new Error('no PostHog client was built');
  return instance as unknown as { capture: ReturnType<typeof vi.fn> };
}

describe('usage funnel client (decision 035)', () => {
  beforeEach(() => {
    resetAnalyticsForTests();
    PostHogMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetAnalyticsForTests();
  });

  it('builds nothing and sends nothing without a key', () => {
    vi.stubEnv('EXPO_PUBLIC_POSTHOG_KEY', '');
    expect(configureAnalytics()).toBe(false);
    track('day_completed');
    expect(PostHogMock).not.toHaveBeenCalled();
  });

  it('builds one anonymous client from the key and host', () => {
    expect(configureAnalytics({ apiKey: 'phc_test', host: 'https://example.test' })).toBe(true);
    expect(configureAnalytics({ apiKey: 'phc_other' })).toBe(true);
    expect(PostHogMock).toHaveBeenCalledOnce();
    const [key, options] = PostHogMock.mock.calls[0];
    expect(key).toBe('phc_test');
    expect(options).toMatchObject({ host: 'https://example.test', personProfiles: 'never' });
  });

  it('builds the client from the env on the first event', () => {
    vi.stubEnv('EXPO_PUBLIC_POSTHOG_KEY', 'phc_env');
    track('app_opened', { source: 'cold_start' });
    expect(PostHogMock).toHaveBeenCalledOnce();
    expect(lastClient().capture).toHaveBeenCalledWith('app_opened', { source: 'cold_start', build_channel: 'development' });
  });

  it('sends the sanitized properties only', () => {
    configureAnalytics({ apiKey: 'phc_test' });
    const sneaky = { window: 'morning', tier: 'must', count: 2, name: 'Stretch for ten minutes' } as unknown as {
      window: 'morning';
      tier: 'must';
      count: number;
    };
    track('ritual_completed', sneaky);
    expect(lastClient().capture).toHaveBeenCalledWith('ritual_completed', {
      window: 'morning',
      tier: 'must',
      count: 2,
      build_channel: 'development',
    });
  });

  it('sends every event with the build channel, read once per run', () => {
    configureAnalytics({ apiKey: 'phc_test' });
    updates.channel = 'production';
    track('day_completed');
    updates.channel = 'preview';
    track('account_deleted');
    expect(lastClient().capture.mock.calls).toEqual([
      ['day_completed', { build_channel: 'production' }],
      ['account_deleted', { build_channel: 'production' }],
    ]);
    updates.channel = undefined;
  });

  it('never throws when the SDK cannot be built', () => {
    PostHogMock.mockImplementationOnce(() => {
      throw new Error('native module missing');
    });
    expect(configureAnalytics({ apiKey: 'phc_test' })).toBe(false);
    expect(() => track('purchase_started')).not.toThrow();
  });

  it('never throws when a capture fails', () => {
    configureAnalytics({ apiKey: 'phc_test' });
    lastClient().capture.mockImplementation(() => {
      throw new Error('queue full');
    });
    expect(() => track('notification_opened')).not.toThrow();
  });
});
