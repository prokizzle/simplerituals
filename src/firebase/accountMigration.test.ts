import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDocs, getDocsFromServer, setDoc } from 'firebase/firestore';
import {
  clearMigrationJournal,
  loadMigrationJournal,
  mergeAccountSnapshots,
  readAccountSnapshot,
  saveMigrationJournal,
  verifyAccountSnapshot,
  writeAccountSnapshot,
  type AccountSnapshot,
} from './accountMigration';

const storage = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => {
      storage.set(key, value);
      return Promise.resolve();
    }),
    removeItem: vi.fn((key: string) => {
      storage.delete(key);
      return Promise.resolve();
    }),
  },
}));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromServer: vi.fn(),
  setDoc: vi.fn(),
}));
vi.mock('./config', () => ({ db: {} }));

const snapshot = (overrides: Partial<AccountSnapshot> = {}): AccountSnapshot => ({
  rituals: [],
  completions: [],
  profile: [],
  ...overrides,
});

describe('Firebase account migration', () => {
  beforeEach(() => {
    storage.clear();
    vi.mocked(getDocs).mockReset();
    vi.mocked(getDocsFromServer).mockReset();
    vi.mocked(setDoc).mockReset().mockResolvedValue(undefined);
  });

  // firestore.rules refuses a client create carrying any server-managed profile
  // field, and refuses an update that changes one. An anonymous user who had
  // bought Pro carried subscriptionStatus in their snapshot; the write to a
  // destination with no profile was a create, and it was rejected AFTER the
  // source account had already been deleted.
  it('strips server-managed profile fields from the client-side write', async () => {
    await writeAccountSnapshot('dest', snapshot({
      profile: [{
        id: 'data',
        data: {
          activePackId: 'slow',
          subscriptionStatus: 'active',
          trialEntriesUsed: 3,
          subscriptionUpdatedAt: 1,
          subscriptionExpiresAt: 2,
          lastForecastNotified: '2026-09-21',
        },
      }],
    }));

    expect(vi.mocked(setDoc).mock.calls).toHaveLength(1);
    expect(vi.mocked(setDoc).mock.calls[0][1]).toEqual({ activePackId: 'slow' });
    expect(vi.mocked(setDoc).mock.calls[0][2]).toEqual({ merge: true });
  });

  // The merged profile write is only safe if verification still holds over it.
  // A destination account keeps its own client-writable fields through the merge
  // — exactly what the merge was for — and whole-document equality would call
  // that a failed migration.
  it('verifies a merged profile that kept the destination account\'s own fields', async () => {
    const document = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
    vi.mocked(getDocsFromServer)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [
        document('data', { activePackId: 'slow', reminderHour: 7, subscriptionStatus: 'active' }),
      ] } as never);

    const expected = snapshot({ profile: [{ id: 'data', data: { activePackId: 'slow' } }] });
    expect(await verifyAccountSnapshot('dest', expected)).toBe(true);
  });

  // Under React Native, Firestore keeps an in-memory cache with eager GC. Offline,
  // getDocs resolves from that cache (usually empty) instead of rejecting, and a
  // switch would journal, delete and merge an empty library. A migration read
  // reaches the server or fails.
  it('reads a snapshot from the server and fails offline rather than read the cache', async () => {
    vi.mocked(getDocsFromServer).mockRejectedValue({ code: 'unavailable' });
    await expect(readAccountSnapshot('anon')).rejects.toMatchObject({ code: 'unavailable' });
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('keeps replacing writes for rituals and completions', async () => {
    await writeAccountSnapshot('dest', snapshot({
      rituals: [{ id: 'r1', data: { title: 'Stretch' } }],
      completions: [{ id: 'c1', data: { completedIds: ['r1'] } }],
    }));

    expect(vi.mocked(setDoc).mock.calls).toHaveLength(2);
    for (const call of vi.mocked(setDoc).mock.calls) expect(call[2]).toBeUndefined();
  });

  it('leaves ritual and completion documents untouched', async () => {
    await writeAccountSnapshot('dest', snapshot({
      rituals: [{ id: 'r1', data: { title: 'Stretch', subscriptionStatus: 'active' } }],
    }));

    expect(vi.mocked(setDoc).mock.calls[0][1])
      .toEqual({ title: 'Stretch', subscriptionStatus: 'active', uid: 'dest' });
  });

  it('verifies a profile the server has since stamped with its own fields', async () => {
    const document = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
    vi.mocked(getDocsFromServer)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [
        document('data', { activePackId: 'slow', subscriptionStatus: 'active' }),
      ] } as never);

    const expected = snapshot({
      profile: [{ id: 'data', data: { activePackId: 'slow', trialEntriesUsed: 9 } }],
    });
    expect(await verifyAccountSnapshot('dest', expected)).toBe(true);
  });

  it('still fails verification when a client-writable profile field did not land', async () => {
    const document = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
    vi.mocked(getDocsFromServer)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [
        document('data', { activePackId: 'calm', subscriptionStatus: 'active' }),
      ] } as never);

    const expected = snapshot({ profile: [{ id: 'data', data: { activePackId: 'slow' } }] });
    expect(await verifyAccountSnapshot('dest', expected)).toBe(false);
  });

  it('keeps existing ritual order and values, then appends anonymous-only rituals', () => {
    const existing = snapshot({
      rituals: [
        { id: 'b', data: { title: 'Existing B', timeOfDay: 'morning', position: 0 } },
        { id: 'same', data: { title: 'Existing wins', timeOfDay: 'morning', position: 1 } },
      ],
    });
    const anonymous = snapshot({
      rituals: [
        { id: 'same', data: { title: 'Anonymous loses', timeOfDay: 'morning', position: 0 } },
        { id: 'a', data: { title: 'Anonymous A', timeOfDay: 'morning', position: 1 } },
      ],
    });

    expect(mergeAccountSnapshots(anonymous, existing).rituals).toEqual([
      { id: 'b', data: { title: 'Existing B', timeOfDay: 'morning', position: 0 } },
      { id: 'same', data: { title: 'Existing wins', timeOfDay: 'morning', position: 1 } },
      { id: 'a', data: { title: 'Anonymous A', timeOfDay: 'morning', position: 2 } },
    ]);
  });

  it('preserves a legacy ritual by inferring its missing window from its time', () => {
    const merged = mergeAccountSnapshots(snapshot({
      rituals: [{ id: 'legacy', data: { displayTime: '19:30', position: 0 } }],
    }), snapshot());

    expect(merged.rituals).toEqual([
      { id: 'legacy', data: { displayTime: '19:30', timeOfDay: 'evening', position: 0 } },
    ]);
  });

  it('unions completion ids for the same day and window', () => {
    const existing = snapshot({
      completions: [{
        id: '2026-07-24_morning',
        data: { dateId: '2026-07-24', timeOfDay: 'morning', completedIds: ['b', 'same'] },
      }],
    });
    const anonymous = snapshot({
      completions: [{
        id: '2026-07-24_morning',
        data: { dateId: '2026-07-24', timeOfDay: 'morning', completedIds: ['same', 'a'] },
      }],
    });

    expect(mergeAccountSnapshots(anonymous, existing).completions[0].data.completedIds)
      .toEqual(['b', 'same', 'a']);
  });

  it('clears the active pack only when custom anonymous rituals are appended', () => {
    const existing = snapshot({
      rituals: [{ id: 'same', data: { timeOfDay: 'evening', position: 0 } }],
      profile: [{ id: 'data', data: { activePackId: 'slow' } }],
    });
    const collisionOnly = snapshot({
      rituals: [{ id: 'same', data: { timeOfDay: 'evening', position: 0 } }],
    });
    const withCustom = snapshot({
      rituals: [{ id: 'custom', data: { timeOfDay: 'evening', position: 0 } }],
    });

    expect(mergeAccountSnapshots(collisionOnly, existing).profile[0].data.activePackId).toBe('slow');
    expect(mergeAccountSnapshots(withCustom, existing).profile[0].data.activePackId).toBeNull();
  });

  it('persists and clears a migration journal', async () => {
    const journal = {
      sourceUid: 'anon',
      stage: 'snapshotted' as const,
      snapshot: snapshot(),
    };

    await saveMigrationJournal(journal);
    expect(await loadMigrationJournal()).toEqual(journal);
    await clearMigrationJournal();
    expect(await loadMigrationJournal()).toBeNull();
  });

  it.each([
    '{',
    '{"sourceUid":"anon"}',
    '{"sourceUid":"anon","stage":"snapshotted","snapshot":{"rituals":[null],"completions":[],"profile":[]}}',
  ])('discards an invalid migration journal', async (raw) => {
    storage.set('simplerituals.pendingAccountMigration', raw);
    expect(await loadMigrationJournal()).toBeNull();
    expect(storage.size).toBe(0);
  });

  it('verifies migrated documents when another device adds data concurrently', async () => {
    const document = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
    vi.mocked(getDocsFromServer)
      .mockResolvedValueOnce({ docs: [
        document('saved', { title: 'Saved', timeOfDay: 'morning', position: 0, uid: 'existing' }),
        document('concurrent', { title: 'Concurrent', timeOfDay: 'morning', position: 1, uid: 'existing' }),
      ] } as never)
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({ docs: [] } as never);

    const expected = snapshot({
      rituals: [{ id: 'saved', data: { title: 'Saved', timeOfDay: 'morning', position: 0 } }],
    });
    expect(await verifyAccountSnapshot('existing', expected)).toBe(true);
  });
});
