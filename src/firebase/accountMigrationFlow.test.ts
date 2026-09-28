import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WriteTimeoutError, WRITE_TIMEOUT_MS } from '../store/writeTimeout';
import type { MigrationJournal } from './accountMigration';

const m = vi.hoisted(() => ({
  loadJournal: vi.fn(),
  saveJournal: vi.fn(),
  clearJournal: vi.fn(),
  readSnapshot: vi.fn(),
  writeSnapshot: vi.fn(),
  verifySnapshot: vi.fn(),
  revenueCatLogIn: vi.fn(),
}));

vi.mock('./accountMigration', () => ({
  loadMigrationJournal: m.loadJournal,
  saveMigrationJournal: m.saveJournal,
  clearMigrationJournal: m.clearJournal,
  readAccountSnapshot: m.readSnapshot,
  writeAccountSnapshot: m.writeSnapshot,
  verifyAccountSnapshot: m.verifySnapshot,
  // The real merge has its own tests; here it only has to be recognisable.
  mergeAccountSnapshots: (anonymous: { rituals: unknown[] }, existing: { rituals: unknown[] }) =>
    ({ ...existing, rituals: [...existing.rituals, ...anonymous.rituals] }),
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('react-native-purchases', () => ({ default: { logIn: m.revenueCatLogIn } }));

import {
  drainPendingMigrationRefreshes,
  finishAccountMigration,
  refreshPendingMigrationSource,
  resumePendingAccountMigration,
} from './accountMigrationFlow';

const ANONYMOUS = { rituals: [{ id: 'anon', data: {} }], completions: [], profile: [] };
const EXISTING = { rituals: [{ id: 'existing', data: {} }], completions: [], profile: [] };
const MERGED = { ...EXISTING, rituals: [...EXISTING.rituals, ...ANONYMOUS.rituals] };

// The journal switchToExistingAccount writes: the destination is named from the
// first stage, before anything is deleted.
const journal = (stage: MigrationJournal['stage'], destinationUid: string | undefined = 'existing-uid') =>
  ({ sourceUid: 'anon-uid', destinationUid, stage, snapshot: ANONYMOUS });

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset().mockResolvedValue(undefined));
  m.loadJournal.mockResolvedValue(null);
  m.readSnapshot.mockResolvedValue(EXISTING);
  m.verifySnapshot.mockResolvedValue(true);
});

describe('finishAccountMigration', () => {
  it('drains in-flight journal refreshes before clearing the journal', async () => {
    vi.useFakeTimers();
    try {
      m.loadJournal.mockResolvedValue(journal('switched'));
      let releaseSnapshot!: (value: unknown) => void;
      const snapshotRead = new Promise((resolve) => {
        releaseSnapshot = resolve;
      });
      m.readSnapshot
        .mockImplementationOnce(async () => snapshotRead as never)
        .mockResolvedValue(EXISTING);

      const refresh = refreshPendingMigrationSource('anon-uid');
      void refresh.catch(() => {});
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
      await expect(refresh).rejects.toBeInstanceOf(WriteTimeoutError);

      const finish = finishAccountMigration('existing-uid', journal('switched'));
      releaseSnapshot({ rituals: [{ id: 'stale', data: {} }], completions: [], profile: [] });
      await finish;

      expect(m.clearJournal).toHaveBeenCalledOnce();
      if (m.saveJournal.mock.calls.length > 0) {
        expect(m.saveJournal.mock.invocationCallOrder[0]).toBeLessThan(m.clearJournal.mock.invocationCallOrder[0]);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for a timed-out journal write and blocks new refreshes until clear completes', async () => {
    vi.useFakeTimers();
    try {
      m.loadJournal.mockResolvedValue(journal('switched'));
      let releaseSave!: () => void;
      let markSaveStarted!: () => void;
      const saveStarted = new Promise<void>((resolve) => { markSaveStarted = resolve; });
      const saveBlocked = new Promise<void>((resolve) => { releaseSave = resolve; });
      m.saveJournal.mockImplementationOnce(async () => {
        markSaveStarted();
        await saveBlocked;
      });

      const refresh = refreshPendingMigrationSource('anon-uid');
      void refresh.catch(() => {});
      await saveStarted;
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
      await expect(refresh).rejects.toBeInstanceOf(WriteTimeoutError);

      const finish = finishAccountMigration('existing-uid', journal('switched'));
      const duringFinalization = refreshPendingMigrationSource('anon-uid');
      await expect(duringFinalization).resolves.toBeUndefined();
      for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
      expect(m.saveJournal).toHaveBeenCalledOnce();
      expect(m.clearJournal).not.toHaveBeenCalled();

      releaseSave();
      await finish;
      expect(m.saveJournal.mock.invocationCallOrder[0]).toBeLessThan(m.clearJournal.mock.invocationCallOrder[0]);
      expect(m.clearJournal).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('resumePendingAccountMigration', () => {
  it('lets the newest concurrent journal refresh win', async () => {
    m.loadJournal.mockResolvedValue(journal('source-deleted'));
    let releaseFirst!: (value: unknown) => void;
    let releaseSecond!: (value: unknown) => void;
    const firstSnapshot = new Promise((resolve) => { releaseFirst = resolve; });
    const secondSnapshot = new Promise((resolve) => { releaseSecond = resolve; });
    m.readSnapshot
      .mockImplementationOnce(async () => firstSnapshot as never)
      .mockImplementationOnce(async () => secondSnapshot as never);

    const first = refreshPendingMigrationSource('anon-uid');
    const second = refreshPendingMigrationSource('anon-uid');

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(m.readSnapshot).toHaveBeenCalledTimes(2);
    releaseFirst({ rituals: [{ id: 'first', data: {} }], completions: [], profile: [] });
    await first;
    expect(m.saveJournal).not.toHaveBeenCalled();

    releaseSecond({ rituals: [{ id: 'second', data: {} }], completions: [], profile: [] });
    await second;

    expect(m.saveJournal.mock.calls).toEqual([
      [{ sourceUid: 'anon-uid', destinationUid: 'existing-uid', stage: 'source-deleted', snapshot: { rituals: [{ id: 'second', data: {} }], completions: [], profile: [] } }],
    ]);
  });

  it('times out a hung refresh and ignores its late stale save once a newer refresh starts', async () => {
    vi.useFakeTimers();
    m.loadJournal.mockResolvedValue(journal('source-deleted'));
    let releaseFirst!: (value: unknown) => void;
    const firstSnapshot = new Promise((resolve) => { releaseFirst = resolve; });
    m.readSnapshot
      .mockImplementationOnce(async () => firstSnapshot as never)
      .mockResolvedValueOnce({ rituals: [{ id: 'fresh', data: {} }], completions: [], profile: [] });

    const first = refreshPendingMigrationSource('anon-uid');
    void first.catch(() => {});
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await expect(first).rejects.toBeInstanceOf(WriteTimeoutError);

    await expect(refreshPendingMigrationSource('anon-uid')).resolves.toBeUndefined();
    releaseFirst({ rituals: [{ id: 'stale', data: {} }], completions: [], profile: [] });
    await Promise.resolve();

    expect(m.saveJournal.mock.calls).toEqual([
      [{ sourceUid: 'anon-uid', destinationUid: 'existing-uid', stage: 'source-deleted', snapshot: { rituals: [{ id: 'fresh', data: {} }], completions: [], profile: [] } }],
    ]);
    vi.useRealTimers();
  });

  it('drains and invalidates in-flight refreshes before a direct journal mutation', async () => {
    vi.useFakeTimers();
    m.loadJournal.mockResolvedValue(journal('source-deleted'));
    let releaseSave!: () => void;
    let markSaveStarted!: () => void;
    const saveStarted = new Promise<void>((resolve) => { markSaveStarted = resolve; });
    const saveBlocked = new Promise<void>((resolve) => { releaseSave = resolve; });
    m.saveJournal.mockImplementationOnce(async () => {
      markSaveStarted();
      await saveBlocked;
    });

    const first = refreshPendingMigrationSource('anon-uid');
    void first.catch(() => {});
    await saveStarted;
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await expect(first).rejects.toBeInstanceOf(WriteTimeoutError);

    let drainFinished = false;
    const drain = drainPendingMigrationRefreshes().then(() => { drainFinished = true; });
    await Promise.resolve();
    expect(drainFinished).toBe(false);
    releaseSave();
    await drain;

    expect(m.saveJournal).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('does nothing when no switch is pending', async () => {
    await resumePendingAccountMigration('anon-uid');
    expect(m.writeSnapshot).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Killed after the source delete but before the session moved: the app is
  // still the anonymous source, so the library goes back where it came from.
  it.each(['snapshotted', 'source-deleted'] as const)(
    'restores the library when the app starts again as the source (%s)',
    async (stage) => {
      m.loadJournal.mockResolvedValue(journal(stage));
      await resumePendingAccountMigration('anon-uid');
      expect(m.writeSnapshot).toHaveBeenCalledWith('anon-uid', ANONYMOUS);
      expect(m.verifySnapshot).toHaveBeenCalledWith('anon-uid', ANONYMOUS);
      expect(m.clearJournal).toHaveBeenCalledOnce();
      expect(m.writeSnapshot).not.toHaveBeenCalledWith('existing-uid', expect.anything());
      expect(m.revenueCatLogIn).not.toHaveBeenCalled();
    },
  );

  it('keeps the journal when the restored library cannot be verified', async () => {
    m.loadJournal.mockResolvedValue(journal('source-deleted'));
    m.verifySnapshot.mockResolvedValue(false);
    await expect(resumePendingAccountMigration('anon-uid'))
      .rejects.toThrow('Could not restore rituals after account switch failed');
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Killed after the session moved but before the switched stage was saved:
  // the app starts as the destination the journal already names.
  it.each(['source-deleted', 'switched'] as const)(
    'finishes the merge when the app starts as the destination (%s)',
    async (stage) => {
      m.loadJournal.mockResolvedValue(journal(stage));
      await resumePendingAccountMigration('existing-uid');
      expect(m.saveJournal).toHaveBeenCalledWith(
        { sourceUid: 'anon-uid', destinationUid: 'existing-uid', stage: 'switched', snapshot: ANONYMOUS },
      );
      expect(m.readSnapshot).toHaveBeenCalledWith('existing-uid');
      expect(m.writeSnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
      expect(m.verifySnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
      expect(m.revenueCatLogIn).toHaveBeenCalledWith('existing-uid');
      expect(m.revenueCatLogIn.mock.invocationCallOrder[0])
        .toBeLessThan(m.clearJournal.mock.invocationCallOrder[0]);
    },
  );

  it('keeps the journal when the merged library cannot be verified', async () => {
    m.loadJournal.mockResolvedValue(journal('switched'));
    m.verifySnapshot.mockResolvedValue(false);
    await expect(resumePendingAccountMigration('existing-uid'))
      .rejects.toThrow('Could not verify migrated account data');
    expect(m.revenueCatLogIn).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Build 24 wrote no destination before its sign-in. Its journals still finish
  // in the account the app starts in, as they always have.
  it('still finishes a build 24 journal that names no destination', async () => {
    m.loadJournal.mockResolvedValue(journal('source-deleted', undefined));
    await resumePendingAccountMigration('existing-uid');
    expect(m.writeSnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
    expect(m.clearJournal).toHaveBeenCalledOnce();
  });

  it.each([
    ['a switch the journal names for another destination', journal('switched', 'old-existing')],
    ['a switch that has not yet left its source', journal('snapshotted')],
  ])('leaves %s pending without blocking startup', async (_label, pending) => {
    m.loadJournal.mockResolvedValue(pending);
    await expect(resumePendingAccountMigration('someone-else')).resolves.toBeUndefined();
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.writeSnapshot).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });
});
