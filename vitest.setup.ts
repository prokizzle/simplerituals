import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// @sentry/react-native pulls in native modules that do not resolve under jsdom,
// and any file reporting an error transitively imports it. Stub it once here
// rather than in every suite that happens to touch a catch path.
vi.mock('@sentry/react-native', () => ({
  init: vi.fn(),
  wrap: (component: unknown) => component,
  captureException: vi.fn(),
}));

// @expo/vector-icons resolves `createIconSet` without a file extension, which only
// Metro can follow — under Node ESM it throws at import time and takes the whole
// suite file down with it.
//
// The stub renders a hidden marker rather than null so both things stay testable:
// `[data-icon="lock"]` lets a test assert an icon IS shown (TopBar's premium locks),
// while `aria-hidden` keeps it out of computed accessible names, which is what the
// Row tests assert. Returning null would have silently deleted the lock coverage.
// posthog-react-native loads Expo's winter runtime, which does not evaluate under jsdom, and the
// store reaches it through the usage funnel (decision 035). A constructor spy with a capture spy:
// src/analytics tests assert what is built and sent; every other suite captures into nothing.
vi.mock('posthog-react-native', () => ({
  default: vi.fn(function PostHogStub(this: { capture: unknown }) {
    this.capture = vi.fn();
  }),
}));

// expo-updates is a native module; under jsdom it has no implementation. Stubbed
// as spies rather than no-ops so a test can assert reloadAsync is NEVER called —
// that is the whole OTA policy (see src/updates/otaUpdates.ts).
vi.mock('expo-updates', () => ({
  isEnabled: true,
  checkForUpdateAsync: vi.fn(),
  fetchUpdateAsync: vi.fn(),
  reloadAsync: vi.fn(),
}));

// expo-haptics is native. Spies, so a store test can assert the check-off haptic
// (SIM-186) without every suite that toggles a ritual having to mock it.
vi.mock('expo-haptics', () => ({
  selectionAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

// expo-store-review is native too. The store reaches it through the all-clear
// rating ask (SIM-187). Default to "unavailable" so no suite opens a sheet by accident.
vi.mock('expo-store-review', () => ({
  isAvailableAsync: vi.fn(() => Promise.resolve(false)),
  requestReview: vi.fn(() => Promise.resolve()),
  storeUrl: vi.fn(() => null),
}));

// expo-constants loads expo-modules-core, which can't evaluate under jsdom. The store
// now reaches it through config/links (the rating ask's app version, SIM-187). A neutral
// default here; suites that need specific extras keep their own vi.mock.
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '0.0.0-test', extra: {} } },
}));

// react-native-safe-area-context ships a native SafeAreaView whose codegen spec
// does not evaluate under jsdom. The sheets wrap their content in it (SIM Android
// edge-to-edge), so stub it once: the view renders as a plain View, insets are zero.
// Suites that only need useSafeAreaInsets may still override this with their own vi.mock.
// A suite that needs non-zero insets wraps its tree in SafeAreaInsetsContext.Provider,
// as the library's own hook reads that context.
vi.mock('react-native-safe-area-context', async () => {
  const React = await import('react');
  const { View } = await import('react-native');
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const SafeAreaInsetsContext = React.createContext(insets);
  return {
    SafeAreaInsetsContext,
    SafeAreaView: ({ edges: _edges, ...props }: Record<string, unknown>) => React.createElement(View, props),
    SafeAreaProvider: ({ children }: { children: unknown }) => children,
    useSafeAreaInsets: () => React.useContext(SafeAreaInsetsContext),
  };
});

vi.mock('@expo/vector-icons', async () => {
  const React = await import('react');
  return {
    Feather: ({ name }: { name: string }) =>
      React.createElement('span', { 'data-icon': name, 'aria-hidden': true }),
  };
});

// Unmount React trees between tests so the jsdom document stays clean.
afterEach(() => {
  cleanup();
});
