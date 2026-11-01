import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POSTHOG_HOST,
  allowlistBeforeSend,
  buildPostHogOptions,
  posthogEnvFromProcess,
  resolvePostHogEnv,
} from './posthogOptions';

describe('PostHog env (decision 014)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is off without a key, or with a blank one', () => {
    expect(resolvePostHogEnv({})).toBeNull();
    expect(resolvePostHogEnv({ apiKey: '   ', host: 'https://eu.i.posthog.com' })).toBeNull();
  });

  it('trims the key and defaults the host to the US cloud', () => {
    expect(resolvePostHogEnv({ apiKey: ' phc_test ' })).toEqual({ apiKey: 'phc_test', host: DEFAULT_POSTHOG_HOST });
    expect(resolvePostHogEnv({ apiKey: 'phc_test', host: '  ' })?.host).toBe(DEFAULT_POSTHOG_HOST);
    expect(resolvePostHogEnv({ apiKey: 'phc_test', host: ' https://eu.i.posthog.com ' })?.host)
      .toBe('https://eu.i.posthog.com');
  });

  it('reads the EXPO_PUBLIC_POSTHOG_* variables', () => {
    vi.stubEnv('EXPO_PUBLIC_POSTHOG_KEY', 'phc_env');
    vi.stubEnv('EXPO_PUBLIC_POSTHOG_HOST', 'https://example.test');
    expect(posthogEnvFromProcess()).toEqual({ apiKey: 'phc_env', host: 'https://example.test' });
  });
});

describe('PostHog options (decision 035)', () => {
  const options = buildPostHogOptions('https://us.i.posthog.com', { osName: 'ios', appVersion: '1.0.5' });

  it('is anonymous: no person profiles and no default person properties', () => {
    expect(options.personProfiles).toBe('never');
    expect(options.setDefaultPersonProperties).toBe(false);
  });

  it('turns off every capture path the funnel does not use', () => {
    expect(options).toMatchObject({
      enableSessionReplay: false,
      captureAppLifecycleEvents: false,
      capturePushNotificationOpened: false,
      errorTracking: { autocapture: false },
      preloadFeatureFlags: false,
      disableRemoteFeatureFlags: true,
      disableRemoteConfig: true,
      disableSurveys: true,
      disableGeoip: true,
    });
  });

  it('reports only the OS name and app version as device facts', () => {
    const custom = options.customAppProperties;
    expect(typeof custom).toBe('function');
    if (typeof custom !== 'function') return;
    expect(custom({ $device_name: 'Test iPhone', $os_name: 'iOS' })).toEqual({
      $os_name: 'ios',
      $app_version: '1.0.5',
    });
  });

  it('lets only allowlisted funnel events leave the SDK', () => {
    expect(options.before_send).toBe(allowlistBeforeSend);
    expect(allowlistBeforeSend({ event: 'day_completed', properties: {} })).toMatchObject({ event: 'day_completed' });
    for (const event of ['$screen', '$identify', '$exception', '$set', '$autocapture', 'Application Opened']) {
      expect(allowlistBeforeSend({ event, properties: {} })).toBeNull();
    }
  });

  it('strips what the SDK adds after capture, keeping only the event keys and the ingest keys', () => {
    const sent = allowlistBeforeSend({
      event: 'ritual_completed',
      properties: {
        window: 'morning',
        count: 2,
        token: 'phc_test',
        distinct_id: 'install-id',
        $lib: 'posthog-react-native',
        $lib_version: '4.81.2',
        $process_person_profile: false,
        $geoip_disable: true,
        $os_name: 'ios',
        $app_version: '1.0.5',
        $device_name: 'Test iPhone',
        $device_model: 'iPhone99,1',
        $locale: 'en-US',
        $timezone: 'Europe/Zurich',
        $session_id: 'session',
        $ip: '203.0.113.7',
        $screen_width: 390,
      },
      $set: { email: 'someone@example.test' },
      $set_once: { first_seen: 'today' },
    });
    expect(sent?.properties).toEqual({
      window: 'morning',
      count: 2,
      token: 'phc_test',
      distinct_id: 'install-id',
      $lib: 'posthog-react-native',
      $lib_version: '4.81.2',
      $process_person_profile: false,
      $geoip_disable: true,
      $os_name: 'ios',
      $app_version: '1.0.5',
    });
    expect(sent?.$set).toBeUndefined();
    expect(sent?.$set_once).toBeUndefined();
  });

  it('keeps no event-specific keys on an event without properties', () => {
    expect(allowlistBeforeSend({ event: 'day_completed', properties: { window: 'morning', $locale: 'en' } })?.properties)
      .toEqual({});
    expect(allowlistBeforeSend({ event: 'notification_opened' })?.properties).toEqual({});
  });
});
