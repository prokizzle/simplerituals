import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/react-native';
import type { Breadcrumb, Event, Integration } from '@sentry/core';
import {
  SENTRY_SAMPLE_RATES,
  beforeBreadcrumb,
  beforeSendLog,
  beforeSendEvent,
  beforeSendTransactionEvent,
  buildSentryIntegrations,
  filterAppBreadcrumb,
  logPurchaseFunnelEvent,
  sanitizeBreadcrumbUrl,
} from './sentry';
import { FILTERED } from './sentryScrub';

const { logInfo } = vi.hoisted(() => ({ logInfo: vi.fn() }));
vi.mock('@sentry/react-native', () => ({
  breadcrumbsIntegration: vi.fn(() => ({ name: 'Breadcrumbs' })),
  logger: { info: logInfo },
}));

const RITUAL = 'Call Mum before her chemo appointment';

afterEach(() => {
  vi.clearAllMocks();
});

describe('sanitizeBreadcrumbUrl', () => {
  it('filters tokens and signatures a signed audio or storage URL carries, and keeps the rest', () => {
    const sanitized = sanitizeBreadcrumbUrl(
      'https://storage.example.com/a.m4a?token=t0k&X-Goog-Signature=abc&X-Goog-Credential=cred&alt=media',
    );

    expect(sanitized).not.toContain('t0k');
    expect(sanitized).not.toContain('abc');
    expect(sanitized).not.toContain('cred');
    expect(sanitized).toContain('token=%5Bfiltered%5D');
    expect(sanitized).toContain('alt=media');
  });

  it('returns a URL with nothing sensitive in its query as it was given', () => {
    const url = 'https://x.supabase.co/rest/v1/rituals?select=id';

    expect(sanitizeBreadcrumbUrl(url)).toBe(url);
  });

  it('returns a string it cannot parse as it is', () => {
    expect(sanitizeBreadcrumbUrl('not-a-url')).toBe('not-a-url');
  });
});

describe('filterAppBreadcrumb', () => {
  it('drops console breadcrumbs from a release build', () => {
    expect(filterAppBreadcrumb({ category: 'console', message: RITUAL }, false)).toBeNull();
  });

  it('defaults to the build it runs in, which under test is a release build', () => {
    expect(filterAppBreadcrumb({ category: 'console', message: RITUAL })).toBeNull();
  });

  it('keeps console breadcrumbs in development', () => {
    const crumb: Breadcrumb = { category: 'console', message: 'x' };

    expect(filterAppBreadcrumb(crumb, true)).toBe(crumb);
  });

  it('filters the API key a Firestore REST call carries', () => {
    const crumb = filterAppBreadcrumb({
      category: 'xhr',
      data: { url: 'https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents:commit?key=AIzaSecret' },
    });

    expect(crumb?.data?.url).not.toContain('AIzaSecret');
  });

  it('sanitizes the URL of an xhr or http breadcrumb', () => {
    const xhr = filterAppBreadcrumb({ category: 'xhr', data: { url: 'https://a.test/?token=s', method: 'GET' } });
    const http = filterAppBreadcrumb({ type: 'http', data: { url: 'https://a.test/?token=s' } });

    expect(xhr?.data).toEqual({ url: 'https://a.test/?token=%5Bfiltered%5D', method: 'GET' });
    expect(http?.data?.url).toBe('https://a.test/?token=%5Bfiltered%5D');
  });

  it('leaves other breadcrumbs, and an xhr one without a string URL, as they are', () => {
    const playback: Breadcrumb = { category: 'ritual', data: { url: 'https://a.test/?token=s' } };
    const xhr: Breadcrumb = { category: 'xhr', data: { status_code: 500 } };

    expect(filterAppBreadcrumb(playback)).toBe(playback);
    expect(filterAppBreadcrumb(xhr)).toBe(xhr);
  });
});

describe('beforeBreadcrumb', () => {
  it('scrubs content from a breadcrumb the app filter keeps', () => {
    const crumb = beforeBreadcrumb({
      category: 'sentry.exception',
      message: `No document to update: users/uid-1/rituals/r-1`,
      data: { title: RITUAL },
    });

    expect(crumb?.data).toEqual({ title: FILTERED });
    expect(crumb?.message).toBe(`No document to update: users/${FILTERED}`);
  });

  it('returns null for a breadcrumb the app filter drops', () => {
    expect(beforeBreadcrumb({ category: 'console', message: RITUAL })).toBeNull();
  });

  it('drops a breadcrumb it cannot scrub instead of throwing at the caller', () => {
    const data = {
      get detail(): string {
        throw new Error('unreadable');
      },
    };
    // A throwing getter is filtered; a Proxy that throws on enumeration cannot be walked at all.
    const hostile = new Proxy(data, {
      ownKeys() {
        throw new Error('unreadable');
      },
    });

    expect(beforeBreadcrumb({ category: 'x', data: hostile })).toBeNull();
  });
});

describe('beforeSendEvent and beforeSendTransactionEvent', () => {
  // GOO-1112: alert rules match the Test Lab tags, so the content scrub must keep them.
  it('keeps the Test Lab tags', () => {
    const tags = { test_lab: 'true', test_lab_signal: 'prelaunch_build' };
    expect(beforeSendEvent({ tags } as Event)?.tags).toEqual(tags);
  });

  it('scrub content from an event', () => {
    const event: Event = { extra: { ritualId: 'r', ritual: { n: RITUAL } } };

    expect(beforeSendEvent(event)).toEqual({ extra: { ritualId: 'r', ritual: FILTERED } });
    expect(beforeSendTransactionEvent(event)).toEqual({ extra: { ritualId: 'r', ritual: FILTERED } });
  });

  it('sanitizes the span URLs and data of a transaction (GOO-877)', () => {
    const transaction: Event = {
      type: 'transaction',
      spans: [
        {
          span_id: 's',
          trace_id: 't',
          start_timestamp: 1,
          description: 'GET https://h.co/rest/v1/x?user_id=eq.1&select=id',
          data: { 'http.url': 'https://h.co/a?token=t&page=1', 'http.query': '?apikey=k', email: 'me@example.com' },
        },
      ],
    };

    expect(beforeSendTransactionEvent(transaction)?.spans).toEqual([
      {
        span_id: 's',
        trace_id: 't',
        start_timestamp: 1,
        description: `GET https://h.co/rest/v1/x?user_id=${FILTERED}&select=id`,
        data: { 'http.url': `https://h.co/a?token=${FILTERED}&page=1`, 'http.query': `?apikey=${FILTERED}`, email: FILTERED },
      },
    ]);
  });

  it('send an event with nothing to scrub as it is', () => {
    const event: Event = { extra: { ritualId: 'r' } };

    expect(beforeSendEvent(event)).toBe(event);
  });
});

describe('the user on a JS event (GOO-1016)', () => {
  // A synthetic uid. Simple Rituals never sets a Sentry user; this proves that a user put on an
  // event some other way (the native scope, a future setUser) never leaves.
  const UID = 'c1016000-0000-4000-8000-00000000000a';

  it('drops the whole user from an event and from a transaction, whatever it holds', () => {
    const event: Event = { user: { id: UID, email: 'me@example.com', ip_address: '10.0.0.1' }, extra: { ritualId: 'r' } };
    const transaction: Event = { type: 'transaction', user: { id: UID } };

    expect(beforeSendEvent(event)).toEqual({ extra: { ritualId: 'r' } });
    expect(beforeSendTransactionEvent(transaction)).toEqual({ type: 'transaction' });
  });

  it('drops the native installation id a JS event gains from the DeviceContext integration', () => {
    // @sentry/react-native, dist/js/integrations/devicecontext.js: when an event has no user,
    // DeviceContext copies the native scope's user onto it, which with no user set natively is
    // Sentry's per-install installation id. Integration processEvent hooks run while the event
    // is prepared, before beforeSend, so this is exactly the event beforeSendEvent receives.
    for (const installationId of ['A1B2C3D4-0000-4000-8000-000000001016', '0123456789abcdef0123456789abcdef']) {
      expect(beforeSendEvent({ user: { id: installationId }, contexts: { device: { family: 'iOS' } } })).toEqual({
        contexts: { device: { family: 'iOS' } },
      });
    }
  });

  it('leaves the input event as it was', () => {
    const event: Event = { user: { id: UID } };

    beforeSendEvent(event);

    expect(event.user).toEqual({ id: UID });
  });
});

describe('buildSentryIntegrations', () => {
  const named = (name: string): Integration => ({ name }) as Integration;

  it('refuses session replay and replaces the default breadcrumbs integration', () => {
    const defaults = [named('Breadcrumbs'), named('MobileReplay'), named('ReactNativeErrorHandlers')];

    const names = buildSentryIntegrations(defaults, false).map((integration) => integration.name);

    expect(names).toEqual(['ReactNativeErrorHandlers', 'Breadcrumbs']);
    expect(Sentry.breadcrumbsIntegration).toHaveBeenCalledWith({ console: false, xhr: true, sentry: true });
  });

  it('records console breadcrumbs only in development', () => {
    buildSentryIntegrations([], true);

    expect(Sentry.breadcrumbsIntegration).toHaveBeenCalledWith({ console: true, xhr: true, sentry: true });
  });

  it('defaults to the build it runs in, which under test is a release build', () => {
    buildSentryIntegrations([]);

    expect(Sentry.breadcrumbsIntegration).toHaveBeenCalledWith({ console: false, xhr: true, sentry: true });
  });
});

describe('SENTRY_SAMPLE_RATES', () => {
  it('turns replay off and samples few traces', () => {
    expect(SENTRY_SAMPLE_RATES).toEqual({
      tracesSampleRate: 0.05,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
    });
  });

  it('sets no profiling rate, since any number, 0 included, makes the SDK add its Hermes profiler', () => {
    expect(SENTRY_SAMPLE_RATES).not.toHaveProperty('profilesSampleRate');
  });
});

describe('Sentry purchase funnel logs', () => {
  it('keeps only the valid trigger from a paywall-viewed log', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'paywall_viewed',
      attributes: { trigger: 'settings_card', uid: 'private-uid', ritual: 'private text' },
    });

    expect(result?.attributes).toEqual({ trigger: 'settings_card' });
  });

  it('drops the user attributes the SDK puts on a log (GOO-1016)', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'paywall_viewed',
      attributes: { trigger: 'settings_card', 'user.id': 'c1016000-0000-4000-8000-00000000000a', 'user.email': 'me@example.com' },
    });

    expect(result?.attributes).toEqual({ trigger: 'settings_card' });
  });

  it('drops a paywall-viewed log with an unknown trigger', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'paywall_viewed',
      attributes: { trigger: 'other', uid: 'private-uid' },
    });

    expect(result?.attributes).toBeUndefined();
  });

  it('keeps a RevenueCat code and strips unapproved failure attributes', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'purchase_failed',
      attributes: { error_code: '20', uid: 'private-uid', message: 'private text' },
    });

    expect(result?.attributes).toEqual({ error_code: '20' });
  });

  it('drops malformed error codes and records no other failure properties', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'restore_failed',
      attributes: { error_code: 'private error message', entitled: true },
    });

    expect(result?.attributes).toBeUndefined();
  });

  it('keeps only the entitlement boolean on restore completion', () => {
    const result = beforeSendLog({
      level: 'info',
      message: 'restore_completed',
      attributes: { entitled: false, uid: 'private-uid' },
    });

    expect(result?.attributes).toEqual({ entitled: false });
  });

  it('drops unrecognized log messages entirely', () => {
    expect(beforeSendLog({ level: 'info', message: 'user entered ritual title' })).toBeNull();
  });

  it('uses a static log event and does not let Sentry failures escape', () => {
    logInfo.mockImplementationOnce(() => { throw new Error('Sentry unavailable'); });

    expect(() => logPurchaseFunnelEvent('purchase_started')).not.toThrow();
    expect(logInfo).toHaveBeenCalledWith('purchase_started', undefined);
  });
});
