# Pattern: Hoisted module mocks for backends, native modules, hooks and build scripts

## Description

Logic and store tests replace the persistence SDK, native modules and config modules with hoisted
spies declared before the module under test is imported — because the store opens connections at
module evaluation time.

The same family covers native-module mocks that must include their enum shapes, module-load-time
environment branches tested by resetting the registry and re-importing, behavioural hooks driven
with `renderHook`, build scripts verified by spawning them, and an import-safety test that
deliberately leaves the suspect SDK unmocked.

## When to Use

Any test of code that talks to persistence, a native module, or module-level configuration.

Use module mocks rather than an emulator: they can reject one specific call, or return a promise
that never settles, which is exactly the offline behaviour the write deadline exists for.

Always include enum-like exports in a native-module mock — omitting them yields `undefined` trigger
types that silently pass a shallow assertion.

## Pattern

`vi.hoisted` for the spy handles (`vi.mock` factories are hoisted above ordinary consts), then
`vi.mock` each dependency wired to them, then import the module under test.

Mock `react-native` down to only what the module touches, so the web alias is not dragged into a
pure-logic test.

Reset the store with `setState` in `beforeEach` and drive it through `getState()`.

Force a hang with `mockImplementationOnce(() => new Promise(() => {}))` plus fake timers; force an
interleaving by capturing a pending promise's `reject` and firing it after issuing a second
operation; silence expected `console.error` and restore it.

For env branches: `vi.resetModules()` + `vi.stubEnv` + dynamic import inside the test body. For
hooks: `renderHook` + `act`, reaching into the alert mock's call arguments to invoke a dialog
button. For scripts: `spawnSync(process.execPath, [...])` asserting `status` and `stderr`.

## Example

```typescript
// src/store/ritualStore.test.ts
// Firebase must be mocked BEFORE the store module is imported, since
// the store initializes Firebase connections at module evaluation time.
const batchCommit = vi.hoisted(() => vi.fn());
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'mocked-collection'),
  doc: vi.fn(() => 'mocked-doc'),
  getDocs: vi.fn(async () => ({ forEach: vi.fn(), empty: true, docs: [] })),
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  writeBatch: vi.fn(() => ({ set: vi.fn(), commit: batchCommit })),
}));

vi.mock('../firebase/config', () => ({
  db: {},
  auth: {},
  ensureAuthenticated: vi.fn(async () => 'test-uid'),
}));

import { useRitualStore } from './ritualStore';

    it('serializes rapid postpones so an earlier failure cannot clobber the next order', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      let rejectFirst!: (error: Error) => void;
      batchCommit
        .mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectFirst = reject; }))
        .mockResolvedValueOnce(undefined);
      /* … seed rituals a, b, c … */

      const first = useRitualStore.getState().postponeRitual('a');
      const second = useRitualStore.getState().postponeRitual('b');
      await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledTimes(1));
      rejectFirst(new Error('offline'));

      expect(await first).toBe(false);
      expect(await second).toBe(true);
      expect(useRitualStore.getState().rituals.morning.map(({ id }) => id))
        .toEqual(['a', 'c', 'b']);
      consoleError.mockRestore();
    });

// src/notifications/scheduler.test.ts — the enum shapes must be in the mock
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: (...a: unknown[]) => getPermMock(...a),
  requestPermissionsAsync: (...a: unknown[]) => reqPermMock(...a),
  cancelAllScheduledNotificationsAsync: (...a: unknown[]) => cancelMock(...a),
  scheduleNotificationAsync: (...a: unknown[]) => scheduleMock(...a),
  setNotificationChannelAsync: (...a: unknown[]) => channelMock(...a),
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  AndroidImportance: { DEFAULT: 3 },
}));

// src/AppBootstrap.test.ts — a module-load-time environment branch
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('configures Sentry only when a DSN is present', async () => {
    vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    await import('../App');
    expect(init).toHaveBeenCalledWith({
      dsn: 'https://public@example.ingest.sentry.io/1',
      tracesSampleRate: 0.2,
    });
  });

// src/config/productionPreflight.test.ts — spawn the real script
function runPreflight(overrides: Record<string, string | undefined>) {
  return spawnSync(process.execPath, ['scripts/production-preflight.mjs'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: { ...process.env, EAS_BUILD_PROFILE: 'production', EAS_BUILD_PLATFORM: 'ios',
           EXPO_PUBLIC_RC_IOS_KEY: '', EXPO_PUBLIC_USE_SUPABASE: 'false', ...overrides },
  });
}

  it('blocks an iOS production build without RevenueCat', () => {
    const result = runPreflight({});

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('EXPO_PUBLIC_RC_IOS_KEY is required');
  });

// src/backend/importSafety.test.ts — the SDK is deliberately UNMOCKED here
// @supabase/supabase-js is intentionally UNMOCKED here so a real eager
// createClient (which throws 'supabaseUrl is required' on empty url) surfaces.
  it('imports the backend read facade without constructing the Supabase client', async () => {
    await expect(import('./reads')).resolves.toBeDefined();
  });
```

## Files Using This Pattern

- `src/store/ritualStore.test.ts` — the reference: hoisted `batchCommit`, Firestore and config
  mocked before import, plus the interleaving and never-settling-promise techniques.
- `src/store/ritualStore.initialize.test.ts` — startup ordering with the same mock set.
- `src/store/completionOperations.test.ts` — pure read logic over mocked Firestore.
- `src/firebase/writes.test.ts` — asserts the write-or-delete branch on the mocked SDK.
- `src/firebase/accountDeletion.test.ts` — injected steps, so it needs no backend mocking at all.
- `src/firebase/accountMigration.test.ts` — snapshot, merge and verification over mocked Firestore
  and AsyncStorage.
- `src/notifications/scheduler.test.ts` — native-module mock including the trigger and importance
  enums.
- `src/AppBootstrap.test.ts` — module-load-time env branch via reset + dynamic import.
- `src/components/settings/useDeleteData.test.ts` — `renderHook` + `act`, driving the confirmation
  dialog out of the mocked `Alert`.
- `src/auth/useAccountSignIn.test.ts` — hook behaviour including the quiet cancellation branch.
- `src/hooks/useAndroidBackToToday.test.ts` — behavioural hook with no render output.
- `src/config/productionPreflight.test.ts` — spawns the real build script and asserts exit code and
  stderr.
- `src/backend/importSafety.test.ts` — deliberately leaves the suspect SDK unmocked to prove the
  cold-start import chain is safe with the flag off.

## Related

- [One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](../../decisions/020-vitest-jsdom-testing-strategy.md)
- [Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](../../decisions/013-on-device-reminders.md)
- [Recoverable startup and honest save failures](../../intent/feature-trustworthy-sync-and-startup.md)
- [Permanent account deletion](../../intent/feature-permanent-account-deletion.md)
- [Gentle nudges](../../intent/feature-gentle-reminders.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
