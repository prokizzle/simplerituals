import { beforeEach, describe, expect, it, vi } from 'vitest';

const { preventAutoHideAsync, init, setTags, wrap } = vi.hoisted(() => ({
  preventAutoHideAsync: vi.fn(() => Promise.resolve(true)),
  init: vi.fn(),
  setTags: vi.fn(),
  wrap: vi.fn((component: unknown) => component),
}));

vi.mock('expo-splash-screen', () => ({
  preventAutoHideAsync,
  hideAsync: vi.fn(),
}));
vi.mock('@sentry/react-native', () => ({ init, setTags, wrap }));
vi.mock('expo-font', () => ({ useFonts: () => [true, null] }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('./components/FeedScreen', () => ({ FeedScreen: () => null }));
vi.mock('./components/OnboardingView', () => ({ OnboardingView: () => null }));
vi.mock('./revenuecat/provider', () => ({
  RevenueCatProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('./store/ritualStore', () => ({
  useRitualStore: (selector: (state: unknown) => unknown) =>
    selector({ initialize: vi.fn(), isLoading: false }),
}));
vi.mock('./store/foregroundRefresh', () => ({ refreshOnForeground: vi.fn() }));
vi.mock('./utils/onboardingStorage', () => ({
  isOnboardingComplete: () => Promise.resolve(true),
}));
// The launch reminder sync moved out of App.tsx and into ReminderSync, which
// must sit inside RevenueCatProvider to see entitlement. Stubbed here so this
// suite stays about bootstrap; the sync itself is covered by
// notifications/useReminderSync.test.ts.
vi.mock('./notifications/ReminderSync', () => ({ ReminderSync: () => null }));
// The usage funnel has its own suite (src/analytics); here it is inert.
vi.mock('./analytics/useAppUsageTelemetry', () => ({ useAppUsageTelemetry: () => {} }));

type SentryHooks = {
  enableLogs: boolean;
  beforeSend: (event: object) => unknown;
  beforeSendTransaction: (event: object) => unknown;
  beforeBreadcrumb: (breadcrumb: object) => unknown;
  beforeSendLog: (log: { message: string; attributes?: Record<string, unknown> }) => unknown;
};

describe('app native bootstrap', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('holds the splash screen and wraps the root component', async () => {
    await import('../App');
    expect(preventAutoHideAsync).toHaveBeenCalledOnce();
    expect(wrap).toHaveBeenCalledOnce();
    expect(init).not.toHaveBeenCalled();
    expect(setTags).not.toHaveBeenCalled();
  });

  it('configures Sentry only when a DSN is present', async () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    await import('../App');
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://public@example.ingest.sentry.io/1',
        enableLogs: true,
        tracesSampleRate: 0.05,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        attachScreenshot: false,
        attachViewHierarchy: false,
        sendDefaultPii: false,
      }),
    );
    expect(init.mock.calls[0]?.[0]).not.toHaveProperty('profilesSampleRate');
    // GOO-1112: the Test Lab device tags, set once, after init. Not a pre-launch device here.
    expect(setTags).toHaveBeenCalledTimes(1);
    expect(setTags).toHaveBeenCalledWith({});
    expect(setTags.mock.invocationCallOrder[0]).toBeGreaterThan(init.mock.invocationCallOrder[0]!);
  });

  it('scrubs ritual content from every event, transaction and breadcrumb it sends (SIM-237)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    await import('../App');
    const options = (init.mock.calls[0] as unknown as [SentryHooks])[0];
    const ritual = 'Call Mum before her chemo appointment';
    const event = { extra: { ritualId: 'r-1', ritual: { n: ritual } } };

    expect(JSON.stringify(options.beforeSend(event))).not.toContain(ritual);
    expect(JSON.stringify(options.beforeSendTransaction(event))).not.toContain(ritual);
    expect(JSON.stringify(options.beforeBreadcrumb({ category: 'ui', data: { title: ritual } }))).not.toContain(ritual);
  });

  it('filters structured logs through the purchase-funnel allowlist (SIM-242)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    await import('../App');
    const options = (init.mock.calls[0] as unknown as [SentryHooks])[0];

    expect(options.beforeSendLog({
      message: 'paywall_viewed',
      attributes: { trigger: 'settings_card', ritual: 'private ritual', uid: 'user-1' },
    })).toEqual({ message: 'paywall_viewed', attributes: { trigger: 'settings_card' } });
  });
});
