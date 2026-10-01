/**
 * What `Sentry.init` in App.tsx reads (SIM-237, port of GoodParts' GOO-865 wiring).
 *
 * Every event, transaction and breadcrumb the JS SDK sends passes through the content scrubber in
 * ./sentryScrub.ts. Native crashes are sent by the native SDK and never pass through here; the
 * Sentry project's server-side scrubbers cover those. Session replay is refused outright.
 *
 * `isDev` is a parameter rather than a direct `__DEV__` read for the reason
 * src/updates/otaUpdates.ts gives: vitest defines `__DEV__` as a constant, so only a parameter
 * lets a test reach the development branch.
 */
import * as Sentry from '@sentry/react-native';
import type { Breadcrumb, BreadcrumbHint, Event, Integration } from '@sentry/core';
import { scrubBreadcrumbSafely, scrubEventSafely } from './sentryScrub';

/**
 * Query parameters filtered from breadcrumb URLs. Signed storage URLs carry their access in the
 * query: Firebase and Supabase as `token`, Google Cloud Storage as `X-Goog-Signature` and
 * `X-Goog-Credential`; Firebase's REST calls carry the API key as `key`.
 */
const SENSITIVE_QUERY_KEYS: ReadonlySet<string> = new Set([
  'token',
  'access_token',
  'refresh_token',
  'api_key',
  'apikey',
  'key',
  'password',
  'secret',
  'email',
  'auth',
  'authorization',
  'signature',
  'x-goog-signature',
  'x-goog-credential',
]);

/** A URL with every sensitive query value replaced; a string that is not a URL comes back as is. */
export function sanitizeBreadcrumbUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const sensitive = [...parsed.searchParams.keys()].filter((key) =>
      SENSITIVE_QUERY_KEYS.has(key.toLowerCase()),
    );
    if (sensitive.length === 0) return url;
    for (const key of sensitive) parsed.searchParams.set(key, '[filtered]');
    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * Drop console breadcrumbs from release builds and sanitize the URL of an HTTP breadcrumb. A console
 * line can quote anything it was handed: `reportHandledError` logs every caught value whole with
 * `console.error`, and a Firestore error's message quotes document paths.
 */
export function filterAppBreadcrumb(breadcrumb: Breadcrumb, isDev: boolean = __DEV__): Breadcrumb | null {
  if (breadcrumb.category === 'console' && !isDev) return null;

  const url = breadcrumb.data?.url;
  if (typeof url === 'string' && (breadcrumb.category === 'xhr' || breadcrumb.type === 'http')) {
    return { ...breadcrumb, data: { ...breadcrumb.data, url: sanitizeBreadcrumbUrl(url) } };
  }

  return breadcrumb;
}

/**
 * The app filter, then the content scrubber. The SDK does not catch a throw from this hook, so the
 * scrub cannot throw: a breadcrumb it cannot scrub is dropped.
 */
export function beforeBreadcrumb(breadcrumb: Breadcrumb, _hint?: BreadcrumbHint): Breadcrumb | null {
  const kept = filterAppBreadcrumb(breadcrumb);
  return kept && scrubBreadcrumbSafely(kept);
}

/**
 * `beforeSend`. Never throws: an event that cannot be scrubbed is cut down to its type and stack
 * rather than sent as it is or lost.
 */
export function beforeSendEvent<E extends Event>(event: E): E | null {
  return scrubEventSafely(event);
}

/** `beforeSendTransaction`. Transactions skip `beforeSend`, so they need their own scrub. */
export function beforeSendTransactionEvent<E extends Event>(event: E): E | null {
  return scrubEventSafely(event);
}

/**
 * Default integrations replaced or refused. `Breadcrumbs` is re-added below without console
 * capture in release builds. `MobileReplay` is refused: the SDK adds it whenever either replay
 * rate is a number, 0 included, so zero rates alone do not keep it out. A replay of this app is a
 * recording of someone naming and ticking off their rituals, masked or not.
 */
const REMOVED_DEFAULT_INTEGRATIONS: ReadonlySet<string> = new Set(['Breadcrumbs', 'MobileReplay']);

export function buildSentryIntegrations(defaults: Integration[], isDev: boolean = __DEV__): Integration[] {
  const kept = defaults.filter((integration) => !REMOVED_DEFAULT_INTEGRATIONS.has(integration.name));
  return [...kept, Sentry.breadcrumbsIntegration({ console: isDev, xhr: true, sentry: true })];
}

/**
 * Sampling. Traces were sampled at 0.2 and replay was never configured. Replay is now off in both
 * modes explicitly, and the integration filtered; 5% of traces still shows performance trends, and
 * a trace carries route names and URLs, never content. Profiling was never on here and stays off:
 * there is no `profilesSampleRate` at all, because the SDK adds its Hermes profiler whenever that
 * rate is a number, 0 included.
 */
export const SENTRY_SAMPLE_RATES = {
  tracesSampleRate: 0.05,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
} as const;
