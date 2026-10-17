import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { MockInstance } from 'vitest';

const m = vi.hoisted(() => ({
  signInDetached: vi.fn(),
  dispose: vi.fn(),
  updateCurrentUser: vi.fn(),
  readSnapshot: vi.fn(),
  saveJournal: vi.fn(),
  deleteData: vi.fn(),
  finish: vi.fn(),
  drainRefreshes: vi.fn(),
  restore: vi.fn(),
  refreshSource: vi.fn(),
  resume: vi.fn(),
  loadJournal: vi.fn(),
  setState: vi.fn(),
  loadCompletions: vi.fn(),
  loadRituals: vi.fn(),
}));

vi.mock('firebase/auth', () => ({ updateCurrentUser: m.updateCurrentUser }));
vi.mock('./destinationSession', () => ({ signInDetached: m.signInDetached }));
vi.mock('./accountMigration', () => ({
  readAccountSnapshot: m.readSnapshot, saveMigrationJournal: m.saveJournal, loadMigrationJournal: m.loadJournal,
}));
vi.mock('./accountMigrationFlow', () => ({
  drainPendingMigrationRefreshes: m.drainRefreshes,
  finishAccountMigration: m.finish,
  refreshPendingMigrationSource: m.refreshSource,
  restoreMigrationSource: m.restore,
  resumePendingAccountMigration: m.resume,
}));
vi.mock('./dataReset', () => ({ deleteAllUserData: m.deleteData }));
const store = vi.hoisted(() => ({ completionOps: [] as unknown[] }));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: {
    setState: m.setState,
    getState: () => ({ loadCompletions: m.loadCompletions, loadRituals: m.loadRituals, completionOps: store.completionOps }),
  },
}));

import * as Sentry from '@sentry/react-native';
import { switchToExistingAccount } from './accountSwitch';
import { AccountLinkError } from '../backend/accountLinkError';

const SNAPSHOT = { rituals: [{ id: 'anon', data: {} }], completions: [], profile: [] };
const PENDING = { providerId: 'apple.com' } as never;
const FACTS = { idpCredentialRequested: true, hasPendingToken: true };
let primary: { currentUser: { uid: string } | null };
let consoleError: MockInstance<typeof console.error>;

const firstCalls = (...mocks: { mock: { invocationCallOrder: number[] } }[]) =>
  mocks.map((mock) => mock.mock.invocationCallOrder[0]);
const journalStages = () =>
  m.saveJournal.mock.calls.map(([journal]) => [journal.stage, journal.destinationUid]);
const run = () => switchToExistingAccount(PENDING, 'anon-uid', primary as never, FACTS);

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset().mockResolvedValue(undefined));
  vi.mocked(Sentry.captureException).mockClear();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  primary = { currentUser: { uid: 'anon-uid' } };
  store.completionOps = [];
  m.signInDetached.mockResolvedValue({ user: { uid: 'existing-uid' }, dispose: m.dispose });
  m.updateCurrentUser.mockImplementation(async (_auth: unknown, user: { uid: string }) => {
    primary.currentUser = { uid: user.uid };
  });
  m.readSnapshot.mockResolvedValue(SNAPSHOT);
  m.loadJournal.mockResolvedValue(null);
});

afterEach(() => consoleError.mockRestore());

describe('switchToExistingAccount', () => {
  it('proves the destination before it touches the source, then adopts it and merges', async () => {
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });

    expect(m.signInDetached).toHaveBeenCalledWith(primary, PENDING);
    const [proof, snapshot, remove, adopt, finish] =
      firstCalls(m.signInDetached, m.readSnapshot, m.deleteData, m.updateCurrentUser, m.finish);
    expect(proof).toBeLessThan(snapshot);
    expect(snapshot).toBeLessThan(remove);
    expect(remove).toBeLessThan(adopt);
    expect(adopt).toBeLessThan(finish);
    expect(m.readSnapshot).toHaveBeenCalledWith('anon-uid');
    expect(m.deleteData).toHaveBeenCalledWith('anon-uid');
    expect(m.updateCurrentUser).toHaveBeenCalledWith(primary, { uid: 'existing-uid' });
    // The destination is on the journal from its first write, so a resume can
    // never apply this library to any other account.
    expect(journalStages()).toEqual([
      ['snapshotted', 'existing-uid'],
      ['source-deleted', 'existing-uid'],
      ['switched', 'existing-uid'],
    ]);
    expect(m.finish).toHaveBeenCalledWith('existing-uid', {
      sourceUid: 'anon-uid', destinationUid: 'existing-uid', snapshot: SNAPSHOT, stage: 'switched',
    });
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  // The production failure (2026-09-24): the destination sign-in was refused after
  // build 24 had already deleted the library. Now nothing has been touched yet.
  it('clears the retry banner for a tap the anonymous account failed to save on rebind (SIM-238)', async () => {
    m.finish.mockRejectedValueOnce(new Error('Could not verify migrated account data')).mockResolvedValueOnce(undefined);
    store.completionOps = [{
      uid: 'anon-uid', dayId: '2026-10-16', window: 'morning', ritualId: 'a', kind: 'add',
      seq: 1, status: 'failed', settledAt: 2,
    }];

    await run();

    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({
      uid: 'existing-uid', completionSyncError: null, completionOps: [],
    }));
  });

  it('deletes nothing and restores nothing when the destination sign-in fails', async () => {
    m.signInDetached.mockRejectedValue({ code: 'auth/missing-or-invalid-nonce' });
    const error = await run().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountLinkError);
    expect(error).toMatchObject({
      stage: 'destination-sign-in', code: 'auth/missing-or-invalid-nonce', providerId: 'apple.com', facts: FACTS,
    });
    expect(m.readSnapshot).not.toHaveBeenCalled();
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.deleteData).not.toHaveBeenCalled();
    expect(m.restore).not.toHaveBeenCalled();
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  // A failed restore keeps the only full copy of the library in the one journal
  // key. The switch settles it (restoring it, as the next launch would) before it
  // takes a snapshot and saves a journal over it.
  it('settles a pending journal after the proof and before the snapshot', async () => {
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(m.resume).toHaveBeenCalledWith('anon-uid');
    const [proof, settle, snapshot] = firstCalls(m.signInDetached, m.resume, m.readSnapshot);
    expect(proof).toBeLessThan(settle);
    expect(settle).toBeLessThan(snapshot);
  });

  it('deletes nothing when the pending journal cannot be settled', async () => {
    m.resume.mockRejectedValue({ code: 'unavailable' });
    await expect(run()).rejects.toMatchObject({ stage: 'pending-journal', code: 'unavailable', facts: FACTS });
    expect(m.readSnapshot).not.toHaveBeenCalled();
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.deleteData).not.toHaveBeenCalled();
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  // A journal this account cannot settle (another source's switch, owed to an
  // account the app is not) must not be overwritten either.
  it('refuses to start while a journal it cannot settle is pending', async () => {
    m.loadJournal.mockResolvedValue({ sourceUid: 'other-anon', destinationUid: 'other-uid', stage: 'switched', snapshot: SNAPSHOT });
    await expect(run()).rejects.toMatchObject({ stage: 'pending-journal', code: 'sr/pending-migration' });
    expect(m.readSnapshot).not.toHaveBeenCalled();
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.deleteData).not.toHaveBeenCalled();
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  it('deletes nothing when the source snapshot cannot be read', async () => {
    m.readSnapshot.mockRejectedValue({ code: 'unavailable' });
    await expect(run()).rejects.toMatchObject({ stage: 'source-snapshot', code: 'unavailable' });
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.deleteData).not.toHaveBeenCalled();
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('deletes nothing when the journal cannot be written before the delete', async () => {
    m.saveJournal.mockRejectedValueOnce(new Error('storage full'));
    await expect(run()).rejects.toMatchObject({ stage: 'source-snapshot', code: 'unknown' });
    expect(m.deleteData).not.toHaveBeenCalled();
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('restores the source, still signed in as it, when the delete fails', async () => {
    m.deleteData.mockRejectedValue({ code: 'unavailable' });
    await expect(run()).rejects.toMatchObject({
      stage: 'source-delete', code: 'unavailable', facts: { ...FACTS, restoreFailed: false },
    });
    expect(m.restore).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUid: 'anon-uid', snapshot: SNAPSHOT }),
      { clearJournal: true },
    );
    expect(m.updateCurrentUser).not.toHaveBeenCalled();
    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon-uid', isAuthenticated: true, error: null }));
    expect(m.loadCompletions).toHaveBeenCalledOnce();
    expect(m.loadRituals).toHaveBeenCalledOnce();
    expect(primary.currentUser?.uid).toBe('anon-uid');
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('reports a failed restore and leaves its journal for the next launch', async () => {
    m.deleteData.mockRejectedValue({ code: 'unavailable' });
    m.restore.mockRejectedValue(new Error('Could not restore rituals after account switch failed'));
    await expect(run()).rejects.toMatchObject({ stage: 'source-delete', facts: { restoreFailed: true } });
    expect(consoleError).toHaveBeenCalledWith('Account switch restore failed', expect.any(Error));
    const [reported] = vi.mocked(Sentry.captureException).mock.calls[0] as [Error];
    expect(reported.message).toBe('Could not restore rituals after account switch failed');
  });

  it('restores the source when adopting the destination session fails', async () => {
    m.updateCurrentUser.mockRejectedValue({ code: 'auth/invalid-user-token' });
    await expect(run()).rejects.toMatchObject({ stage: 'adopt-session', code: 'auth/invalid-user-token' });
    expect(m.restore).toHaveBeenCalledOnce();
    expect(m.finish).not.toHaveBeenCalled();
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  // updateCurrentUser sets the user before it persists it. If the persistence
  // write then fails, the switch is not done: the next cold start could still
  // mint an anonymous session. Roll the app back to the source uid and restore
  // its library instead of reporting a full success.
  it('restores the source when adopting the destination moved the session but rejected', async () => {
    let firstAdopt = true;
    m.updateCurrentUser.mockImplementation(async (_auth: unknown, user: { uid: string }) => {
      primary.currentUser = { uid: user.uid };
      if (firstAdopt) {
        firstAdopt = false;
        throw new Error('persistence write failed');
      }
    });
    await expect(run()).rejects.toMatchObject({
      stage: 'adopt-session',
      code: 'unknown',
      facts: { ...FACTS, restoreFailed: false },
    });
    expect(m.finish).not.toHaveBeenCalled();
    expect(m.restore).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUid: 'anon-uid', snapshot: SNAPSHOT }),
      { clearJournal: true },
    );
    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon-uid', isAuthenticated: true, error: null }));
    expect(m.loadCompletions).toHaveBeenCalledOnce();
    expect(m.loadRituals).toHaveBeenCalledOnce();
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  it('restores the source but keeps the journal when the rollback moved the session back but rejected', async () => {
    let calls = 0;
    m.updateCurrentUser.mockImplementation(async (_auth: unknown, user: { uid: string }) => {
      calls += 1;
      primary.currentUser = { uid: user.uid };
      if (calls <= 2) {
        throw new Error(calls === 1 ? 'destination persistence write failed' : 'source persistence write failed');
      }
    });

    await expect(run()).rejects.toMatchObject({
      stage: 'adopt-session',
      code: 'unknown',
      facts: { ...FACTS, restoreFailed: false },
    });
    expect(consoleError).toHaveBeenCalledWith('Account switch revert failed after adopt', expect.any(Error));
    expect(m.finish).not.toHaveBeenCalled();
    expect(m.restore).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUid: 'anon-uid', snapshot: SNAPSHOT }),
      { clearJournal: false },
    );
    expect(m.refreshSource).toHaveBeenCalledWith('anon-uid');
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  it('still rebinds the restored source when retained-journal refresh fails', async () => {
    let calls = 0;
    m.updateCurrentUser.mockImplementation(async (_auth: unknown, user: { uid: string }) => {
      calls += 1;
      primary.currentUser = { uid: user.uid };
      if (calls <= 2) {
        throw new Error(calls === 1 ? 'destination persistence write failed' : 'source persistence write failed');
      }
    });
    m.refreshSource.mockRejectedValueOnce(new Error('journal refresh timed out')).mockResolvedValueOnce(undefined);

    await expect(run()).rejects.toMatchObject({
      stage: 'adopt-session',
      code: 'unknown',
      facts: { ...FACTS, restoreFailed: true },
    });
    expect(consoleError).toHaveBeenCalledWith('Account switch journal refresh failed after restore', expect.any(Error));
    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon-uid', isAuthenticated: true, error: null }));
    expect(m.loadCompletions).toHaveBeenCalledOnce();
    expect(m.loadRituals).toHaveBeenCalledOnce();
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  it('finishes the destination recovery and rebinds the store when the rollback leaves the live session there', async () => {
    let calls = 0;
    m.updateCurrentUser.mockImplementation(async (_auth: unknown, user: { uid: string }) => {
      calls += 1;
      if (calls === 1) {
        primary.currentUser = { uid: user.uid };
        throw new Error('destination persistence write failed');
      }
      throw new Error('source rollback failed before session change');
    });

    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(consoleError).toHaveBeenCalledWith('Account switch revert failed after adopt', expect.any(Error));
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.finish).toHaveBeenCalledWith(
      'existing-uid',
      expect.objectContaining({ sourceUid: 'anon-uid', destinationUid: 'existing-uid' }),
      { clearJournal: false },
    );
    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({ uid: 'existing-uid', isAuthenticated: true, error: null }));
    expect(m.loadCompletions).toHaveBeenCalledOnce();
    expect(m.loadRituals).toHaveBeenCalledOnce();
    expect(primary.currentUser?.uid).toBe('existing-uid');
  });

  it('never restores once the app is the destination; retries the merge and rebinds the store', async () => {
    m.finish.mockRejectedValueOnce(new Error('Could not verify migrated account data')).mockResolvedValueOnce(undefined);
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.finish).toHaveBeenCalledTimes(2);
    expect(m.setState).toHaveBeenCalledWith(expect.objectContaining({ uid: 'existing-uid', isAuthenticated: true, error: null }));
    expect(m.loadCompletions).toHaveBeenCalledOnce();
    expect(m.loadRituals).toHaveBeenCalledOnce();
  });

  it('retries the merge from memory when the switched journal cannot be saved', async () => {
    m.saveJournal.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('storage full'));
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(m.finish).toHaveBeenCalledWith(
      'existing-uid',
      expect.objectContaining({ stage: 'switched' }),
      undefined,
    );
    expect(m.restore).not.toHaveBeenCalled();
  });

  it('surfaces a merge that still fails after the retry, keeping the journal', async () => {
    m.finish.mockRejectedValue(new Error('Could not verify migrated account data'));
    await expect(run()).rejects.toMatchObject({ stage: 'merge', code: 'unknown', facts: FACTS });
    expect(m.restore).not.toHaveBeenCalled();
    expect(m.finish).toHaveBeenCalledTimes(2);
    expect(m.loadRituals).toHaveBeenCalledOnce();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('reports a store rebind that fails after the switch without failing it', async () => {
    m.finish.mockRejectedValueOnce(new Error('Could not verify migrated account data')).mockResolvedValueOnce(undefined);
    m.loadCompletions.mockRejectedValue(new Error('offline'));
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(consoleError).toHaveBeenCalledWith('Account rebind failed after switch', expect.any(Error));
  });
});
