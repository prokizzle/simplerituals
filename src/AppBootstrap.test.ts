import { beforeEach, describe, expect, it, vi } from 'vitest';

const { preventAutoHideAsync, init, wrap } = vi.hoisted(() => ({
  preventAutoHideAsync: vi.fn(() => Promise.resolve(true)),
  init: vi.fn(),
  wrap: vi.fn((component: unknown) => component),
}));

vi.mock('expo-splash-screen', () => ({
  preventAutoHideAsync,
  hideAsync: vi.fn(),
}));
vi.mock('@sentry/react-native', () => ({ init, wrap }));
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
vi.mock('./utils/onboardingStorage', () => ({
  isOnboardingComplete: () => Promise.resolve(true),
}));
// The launch reminder sync moved out of App.tsx and into ReminderSync, which
// must sit inside RevenueCatProvider to see entitlement. Stubbed here so this
// suite stays about bootstrap; the sync itself is covered by
// notifications/useReminderSync.test.ts.
vi.mock('./notifications/ReminderSync', () => ({ ReminderSync: () => null }));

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
  });

  it('configures Sentry only when a DSN is present', async () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    await import('../App');
    expect(init).toHaveBeenCalledWith({
      dsn: 'https://public@example.ingest.sentry.io/1',
      tracesSampleRate: 0.2,
    });
  });
});
