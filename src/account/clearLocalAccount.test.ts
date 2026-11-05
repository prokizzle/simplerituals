import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  order: [] as string[],
  storageError: null as Error | null,
  setState: vi.fn(),
  storage: new Map<string, string>(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    clear: vi.fn(async () => {
      mocks.order.push('storage');
      if (mocks.storageError) throw mocks.storageError;
      mocks.storage.clear();
    }),
    getItem: vi.fn(async (key: string) => mocks.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { mocks.storage.set(key, value); }),
  },
}));
vi.mock('../notifications/scheduler', () => ({
  cancelAllReminders: vi.fn(async () => { mocks.order.push('reminders'); }),
}));
vi.mock('../notifications/reminderLock', () => ({
  withReminderLock: vi.fn(async (fn: () => Promise<void>) => {
    mocks.order.push('lock');
    await fn();
    mocks.order.push('unlock');
  }),
}));
vi.mock('./accountReset', () => ({
  notifyAccountReset: vi.fn(() => { mocks.order.push('reset'); }),
}));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: {
    setState: (...args: unknown[]) => {
      mocks.order.push('store');
      mocks.setState(...args);
    },
  },
}));

import { clearLocalAccount } from './clearLocalAccount';

describe('clearLocalAccount', () => {
  beforeEach(() => {
    mocks.order.length = 0;
    mocks.storageError = null;
    mocks.setState.mockClear();
    mocks.storage.clear();
  });

  it('keeps the install telemetry day stamps and clears everything else (Copilot on #1390)', async () => {
    mocks.storage.set('analytics.snapshotDay', '2026-11-04');
    mocks.storage.set('analytics.firstSeenDay', '2026-10-01');
    mocks.storage.set('simplerituals.onboardingComplete', 'true');
    await clearLocalAccount();
    expect(Object.fromEntries(mocks.storage)).toEqual({
      'analytics.snapshotDay': '2026-11-04',
      'analytics.firstSeenDay': '2026-10-01',
    });
  });

  it('cancels reminders and clears storage under the reminder lock, then resets the store and app', async () => {
    await clearLocalAccount();
    expect(mocks.order).toEqual(['lock', 'reminders', 'storage', 'unlock', 'store', 'reset']);
  });

  it('empties the store to a signed-out state', async () => {
    await clearLocalAccount();
    expect(mocks.setState).toHaveBeenCalledWith(expect.objectContaining({
      uid: null,
      isAuthenticated: false,
      rituals: { morning: [], afternoon: [], evening: [] },
      completions: {},
      completionOps: [],
    }));
  });

  it('still empties the store and returns to first run when storage cannot be cleared', async () => {
    // The session is already gone by now: leaving the old account's rituals on screen, with
    // Settings no longer offering Sign out, would strand the person (Copilot on #1335).
    mocks.storageError = new Error('disk');
    await expect(clearLocalAccount()).rejects.toThrow('disk');
    expect(mocks.order).toEqual(['lock', 'reminders', 'storage', 'store', 'reset']);
  });
});
