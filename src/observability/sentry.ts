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
import type { Breadcrumb, BreadcrumbHint, Event, Integration, Log } from '@sentry/core';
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
  return withoutUser(scrubEventSafely(event));
}

/** `beforeSendTransaction`. Transactions skip `beforeSend`, so they need their own scrub. */
export function beforeSendTransactionEvent<E extends Event>(event: E): E | null {
  return withoutUser(scrubEventSafely(event));
}

/**
 * No JS event leaves with a `user` (GOO-1016). Every app shares one sign-in, so an account id on
 * Sentry events would let one person's reports be joined across apps. Simple Rituals never sets
 * a Sentry user (sentryPrivacyContract.test.ts holds that); this drops any user that reaches an
 * event some other way, the whole object. Structured logs get only their allowlisted attributes
 * (beforeSendLog), so the SDK's user.* attributes never leave either. App-only, so the shared
 * scrubber copies stay identical.
 *
 * What this cannot reach: the native SDKs send their own reports without passing through
 * beforeSend. Native crash reports carry Sentry's per-install installation id as the user id
 * when no user is set (always, here), and release-health sessions carry it as `did`. That id is
 * random and made by Sentry for this app on this device, never the account id, but every account
 * on the device shares it. A JS event gains it from the DeviceContext integration before this
 * runs, so it is dropped here; native-side enrichment after the JS transport cannot be excluded.
 */
function withoutUser<E extends Event>(event: E | null): E | null {
  if (event === null || event.user === undefined) return event;
  const { user: _dropped, ...rest } = event;
  return rest as E;
}

export type PaywallTrigger = 'locked_window' | 'add_on_locked' | 'settings_card';

export type PurchaseFunnelEvent =
  | 'paywall_viewed'
  | 'purchase_started'
  | 'purchase_completed'
  | 'purchase_cancelled'
  | 'purchase_failed'
  | 'purchase_pending'
  | 'restore_started'
  | 'restore_completed'
  | 'restore_failed';

export type PurchaseFunnelAttributes = {
  trigger?: PaywallTrigger;
  error_code?: string;
  entitled?: boolean;
};

const PURCHASE_FUNNEL_EVENTS: ReadonlySet<string> = new Set([
  'paywall_viewed',
  'purchase_started',
  'purchase_completed',
  'purchase_cancelled',
  'purchase_failed',
  'purchase_pending',
  'restore_started',
  'restore_completed',
  'restore_failed',
]);

const PAYWALL_TRIGGERS: ReadonlySet<string> = new Set([
  'locked_window',
  'add_on_locked',
  'settings_card',
]);

/** Structured logs bypass beforeSend; retain only the explicit purchase-funnel allowlist. */
export function beforeSendLog(log: Log): Log | null {
  if (!PURCHASE_FUNNEL_EVENTS.has(log.message)) return null;

  const attributes: Record<string, string | boolean> = {};
  const values = log.attributes ?? {};
  if (
    log.message === 'paywall_viewed' &&
    typeof values.trigger === 'string' &&
    PAYWALL_TRIGGERS.has(values.trigger)
  ) {
    attributes.trigger = values.trigger;
  }
  if (
    ['purchase_cancelled', 'purchase_failed', 'purchase_pending', 'restore_failed'].includes(log.message) &&
    typeof values.error_code === 'string' &&
    /^(?:\d{1,3}|unknown)$/.test(values.error_code)
  ) {
    attributes.error_code = values.error_code;
  }
  if (log.message === 'restore_completed' && typeof values.entitled === 'boolean') {
    attributes.entitled = values.entitled;
  }

  return { ...log, attributes: Object.keys(attributes).length ? attributes : undefined };
}

/** Funnel logs use only static event names and allowlisted attributes; a Sentry error cannot block IAP. */
export function logPurchaseFunnelEvent(event: PurchaseFunnelEvent, attributes?: PurchaseFunnelAttributes): void {
  try {
    Sentry.logger.info(event, attributes);
  } catch {
    // Telemetry must not interrupt a purchase or restore.
  }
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
