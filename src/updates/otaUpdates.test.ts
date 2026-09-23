import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as Updates from 'expo-updates';
import {
  checkAndFetchUpdate,
  createUpdateCheckRunner,
  isOTAEnabled,
  reloadForUpdate,
  shouldThrottleCheck,
  UPDATE_CHECK_INTERVAL_MS,
} from './otaUpdates';

const mockUpdates = vi.mocked(Updates, true);

describe('isOTAEnabled', () => {
  beforeEach(() => {
    (mockUpdates as unknown as { isEnabled: boolean }).isEnabled = true;
  });

  it('is off in development even when updates are configured', () => {
    // Metro serves the bundle in dev; fetching one would fight it.
    expect(isOTAEnabled(true)).toBe(false);
  });

  it('is off when the build has no update URL', () => {
    (mockUpdates as unknown as { isEnabled: boolean }).isEnabled = false;
    expect(isOTAEnabled(false)).toBe(false);
  });

  it('is on for a production build with updates configured', () => {
    expect(isOTAEnabled(false)).toBe(true);
  });
});

describe('shouldThrottleCheck', () => {
  it('never throttles the first check', () => {
    expect(shouldThrottleCheck(null, 1_000)).toBe(false);
  });

  it('throttles inside the interval', () => {
    expect(shouldThrottleCheck(1_000, 1_000 + UPDATE_CHECK_INTERVAL_MS - 1)).toBe(true);
  });

  it('allows a check once the interval has elapsed', () => {
    expect(shouldThrottleCheck(1_000, 1_000 + UPDATE_CHECK_INTERVAL_MS)).toBe(false);
  });

  it('does not lock out checks when the clock jumps backwards', () => {
    // An NTP correction or manual clock change makes `now` earlier than the last
    // check. Treating that as "throttled" would block updates until real time
    // caught up — potentially hours.
    expect(shouldThrottleCheck(10_000, 1_000)).toBe(false);
  });
});

describe('checkAndFetchUpdate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (mockUpdates as unknown as { isEnabled: boolean }).isEnabled = true;
  });

  it('does nothing at all when OTA is disabled', async () => {
    expect(await checkAndFetchUpdate(true)).toBe('disabled');
    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('does not download when no update is available', async () => {
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false } as never);
    expect(await checkAndFetchUpdate(false)).toBe('no-update');
    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  it('downloads when an update is available', async () => {
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true } as never);
    mockUpdates.fetchUpdateAsync.mockResolvedValue({ isNew: true } as never);
    expect(await checkAndFetchUpdate(false)).toBe('fetched');
    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledOnce();
  });

  it('does not report a fetch that produced nothing new', async () => {
    // isNew is false both when the fetch failed and when the server sent a
    // roll-back-to-embedded directive. Treating either as 'fetched' would raise
    // the banner with nothing behind it — tapping Reload would restart straight
    // back into the same bundle.
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true } as never);
    mockUpdates.fetchUpdateAsync.mockResolvedValue({ isNew: false } as never);
    expect(await checkAndFetchUpdate(false)).toBe('no-update');
  });

  it('swallows a failure so the app keeps running its current bundle', async () => {
    mockUpdates.checkForUpdateAsync.mockRejectedValue(new Error('offline'));
    expect(await checkAndFetchUpdate(false)).toBe('error');
  });

  it('never reloads the app on its own', async () => {
    // Fetching must never restart the runtime. Applying an update is only ever
    // reachable through reloadForUpdate, from an explicit tap on the banner —
    // an automatic reload would drop a half-typed ritual name or an optimistic
    // toggle whose write has not settled.
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true } as never);
    mockUpdates.fetchUpdateAsync.mockResolvedValue({ isNew: true } as never);
    await checkAndFetchUpdate(false);
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });
});

describe('createUpdateCheckRunner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (mockUpdates as unknown as { isEnabled: boolean }).isEnabled = true;
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false } as never);
  });

  it('throttles a second run inside the interval', async () => {
    const runner = createUpdateCheckRunner(1_000, false);
    expect(await runner.run(0)).toBe('no-update');
    expect(await runner.run(999)).toBe('throttled');
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledOnce();
  });

  it('runs again once the interval has passed', async () => {
    const runner = createUpdateCheckRunner(1_000, false);
    await runner.run(0);
    expect(await runner.run(1_000)).toBe('no-update');
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it('does not record a timestamp for a throttled run', async () => {
    // If a throttled run advanced the clock, a burst of foreground events could
    // push the next real check out indefinitely.
    const runner = createUpdateCheckRunner(1_000, false);
    await runner.run(0);
    await runner.run(500);
    expect(await runner.run(1_000)).toBe('no-update');
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });
});

describe('reloadForUpdate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (mockUpdates as unknown as { isEnabled: boolean }).isEnabled = true;
  });

  it('drains pending completion writes before tearing down the runtime', async () => {
    // A completion write still in flight when reloadAsync destroys the JS
    // runtime is lost silently: the person ticked a ritual off and it is gone
    // on relaunch.
    const order: string[] = [];
    const { enqueueCompletionWrite } = await import('../store/completionWriteQueue');
    const pending = enqueueCompletionWrite('k', async () => {
      await new Promise((r) => setTimeout(r, 5));
      order.push('write');
    });
    mockUpdates.reloadAsync.mockImplementation(async () => {
      order.push('reload');
    });

    await reloadForUpdate();
    await pending;
    const { reopenCompletionWrites } = await import('../store/completionWriteQueue');
    reopenCompletionWrites();

    expect(order).toEqual(['write', 'reload']);
  });

  it('reports failure so the caller can leave the offer up', async () => {
    mockUpdates.reloadAsync.mockRejectedValue(new Error('reload refused'));
    expect(await reloadForUpdate()).toBe(false);
  });

  it('reports success when the runtime restarts', async () => {
    mockUpdates.reloadAsync.mockResolvedValue(undefined as never);
    expect(await reloadForUpdate()).toBe(true);
  });
});
