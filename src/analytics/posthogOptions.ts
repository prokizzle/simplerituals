import type { PostHogOptions } from 'posthog-react-native';
import { analyticsPropertyKeys } from './analyticsEvents';

export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';

export interface PostHogEnv {
  apiKey?: string;
  host?: string;
}

export interface PostHogAppFacts {
  osName: string;
  appVersion: string;
}

type BeforeSend = NonNullable<Extract<PostHogOptions['before_send'], (...args: never[]) => unknown>>;
type CaptureEvent = Parameters<BeforeSend>[0];

/**
 * Read with static `process.env.EXPO_PUBLIC_*` access: Expo inlines only that form at build time.
 * No fallback key (decision 014): without one the funnel is off.
 */
export function posthogEnvFromProcess(): PostHogEnv {
  return {
    apiKey: process.env.EXPO_PUBLIC_POSTHOG_KEY,
    host: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  };
}

/** The trimmed key and host, or null when no key is set. */
export function resolvePostHogEnv(env: PostHogEnv): { apiKey: string; host: string } | null {
  const apiKey = env.apiKey?.trim();
  if (!apiKey) return null;
  const host = env.host?.trim() || DEFAULT_POSTHOG_HOST;
  return { apiKey, host };
}

/**
 * What the SDK needs to ingest an event: the project token, the install id, the library, the
 * person-profile and GeoIP opt-outs. `$os_name` and `$app_version` are the only device facts kept.
 */
export const POSTHOG_SDK_PROPERTY_KEYS: readonly string[] = [
  'token',
  'distinct_id',
  '$lib',
  '$lib_version',
  '$process_person_profile',
  '$geoip_disable',
  '$os_name',
  '$app_version',
];

/**
 * The last check before the SDK queues an event. Its own events ($screen, $identify, $exception...)
 * are dropped. A funnel event keeps its allowlisted properties and the SDK keys above; everything
 * the SDK adds after capture (device name and model, locale, timezone, session id, any `$ip`) is
 * removed, and person properties (`$set`, `$set_once`) never leave.
 */
export function allowlistBeforeSend(event: CaptureEvent): CaptureEvent | null {
  const eventKeys = analyticsPropertyKeys(event.event);
  if (!eventKeys) return null;
  const allowed = new Set([...POSTHOG_SDK_PROPERTY_KEYS, ...eventKeys]);
  const properties = Object.fromEntries(
    Object.entries(event.properties ?? {}).filter(([key]) => allowed.has(key)),
  );
  return { ...event, properties, $set: undefined, $set_once: undefined };
}

/**
 * Anonymous and minimal (decision 035): no person profiles or person properties, no replay,
 * lifecycle, exception or push capture, no flags, remote config or surveys, no GeoIP, and only the
 * OS name and app version as device facts.
 */
export function buildPostHogOptions(host: string, facts: PostHogAppFacts): PostHogOptions {
  return {
    host,
    personProfiles: 'never',
    setDefaultPersonProperties: false,
    enableSessionReplay: false,
    captureAppLifecycleEvents: false,
    capturePushNotificationOpened: false,
    errorTracking: { autocapture: false },
    preloadFeatureFlags: false,
    disableRemoteFeatureFlags: true,
    disableRemoteConfig: true,
    disableSurveys: true,
    disableGeoip: true,
    before_send: allowlistBeforeSend,
    customAppProperties: () => ({ $os_name: facts.osName, $app_version: facts.appVersion }),
  };
}
