import { Platform } from 'react-native';
import PostHog from 'posthog-react-native';
import { APP_VERSION } from '../config/links';
import { sanitizeAnalyticsEvent, type AnalyticsEvent, type AnalyticsEventMap, type AnalyticsValue } from './analyticsEvents';
import { currentBuildChannel, type BuildChannel } from './buildChannel';
import { buildPostHogOptions, posthogEnvFromProcess, resolvePostHogEnv, type PostHogEnv } from './posthogOptions';

interface CaptureClient {
  capture: (event: string, properties?: Record<string, AnalyticsValue>) => void;
}

/** undefined: not built yet. null: off for this run (no key, or the SDK failed to build). */
let client: CaptureClient | null | undefined;

/** Read once per run: a build's channel cannot change while it is running. */
let buildChannel: BuildChannel | undefined;

function buildClient(env: PostHogEnv): CaptureClient | null {
  const resolved = resolvePostHogEnv(env);
  if (!resolved) return null;
  try {
    const options = buildPostHogOptions(resolved.host, { osName: Platform.OS, appVersion: APP_VERSION });
    return new PostHog(resolved.apiKey, options) as unknown as CaptureClient;
  } catch {
    // An SDK that cannot start leaves the funnel off; the app is unaffected (decision 035).
    return null;
  }
}

/** Builds the client on first use. Exposed with an env for tests; the app never calls it. */
export function configureAnalytics(env: PostHogEnv = posthogEnvFromProcess()): boolean {
  if (client === undefined) client = buildClient(env);
  return client !== null;
}

/** Forgets the client, so a test can configure a fresh one. */
export function resetAnalyticsForTests(): void {
  client = undefined;
  buildChannel = undefined;
}

type PropertyArgs<E extends AnalyticsEvent> =
  keyof AnalyticsEventMap[E] extends never ? [] : [properties: AnalyticsEventMap[E]];

/**
 * Sends one allowlisted funnel event, with the build channel so test devices can be filtered out.
 * Fire-and-forget: it never throws, never awaits, and does nothing when PostHog is not configured.
 */
export function track<E extends AnalyticsEvent>(event: E, ...args: PropertyArgs<E>): void {
  try {
    if (!configureAnalytics()) return;
    buildChannel ??= currentBuildChannel();
    const sanitized = sanitizeAnalyticsEvent(event, args[0] ?? {}, { build_channel: buildChannel });
    if (!sanitized || !client) return;
    client.capture(sanitized.event, sanitized.properties);
  } catch {
    // Telemetry must never interrupt the app.
  }
}
