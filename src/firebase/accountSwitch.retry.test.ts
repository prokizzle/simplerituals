// A retry of the account switch after a failed restore, run through the real
// switch and the real resume/restore flow. Only storage is faked: an in-memory
// server keyed by uid, and the one journal key device storage holds.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

interface Doc { id: string; data: Record<string, unknown> }
interface Library { rituals: Doc[]; completions: Doc[]; profile: Doc[] }

const fake = vi.hoisted(() => ({
  server: new Map<string, Library>(),
  journal: null as unknown,
  failDelete: false,
  failWrite: false,
  updateOutcomes: [] as Array<'ok' | 'throw-after-set' | 'throw-before-set'>,
}));

const empty = (): Library => ({ rituals: [], completions: [], profile: [] });
const ids = (library: Library | undefined) => (library?.rituals ?? []).map(({ id }) => id).sort();
const byId = (a: Doc[], b: Doc[]) => [...new Map([...a, ...b].map((d) => [d.id, d])).values()];

vi.mock('./accountMigration', () => ({
  readAccountSnapshot: async (uid: string) => structuredClone(fake.server.get(uid) ?? empty()),
  writeAccountSnapshot: async (uid: string, snapshot: Library) => {
    if (fake.failWrite) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    const current = fake.server.get(uid) ?? empty();
    fake.server.set(uid, {
      rituals: byId(current.rituals, snapshot.rituals),
      completions: byId(current.completions, snapshot.completions),
      profile: byId(current.profile, snapshot.profile),
    });
  },
  verifyAccountSnapshot: async (uid: string, expected: Library) =>
    ids(expected).every((id) => ids(fake.server.get(uid)).includes(id)),
  mergeAccountSnapshots: (anonymous: Library, existing: Library) => ({
    rituals: byId(anonymous.rituals, existing.rituals),
    completions: byId(anonymous.completions, existing.completions),
    profile: existing.profile,
  }),
  saveMigrationJournal: async (journal: unknown) => { fake.journal = structuredClone(journal); },
  loadMigrationJournal: async () => structuredClone(fake.journal),
  clearMigrationJournal: async () => { fake.journal = null; },
}));
// The delete gets partway (two of three rituals) and then loses the network.
vi.mock('./dataReset', () => ({
  deleteAllUserData: async (uid: string) => {
    const library = fake.server.get(uid) ?? empty();
    if (fake.failDelete) {
      fake.server.set(uid, { ...library, rituals: library.rituals.slice(2) });
      throw Object.assign(new Error('offline'), { code: 'unavailable' });
    }
    fake.server.set(uid, empty());
  },
}));
vi.mock('./destinationSession', () => ({
  signInDetached: async () => ({ user: { uid: 'existing-uid' }, dispose: async () => {} }),
}));
vi.mock('firebase/auth', () => ({
  updateCurrentUser: async (auth: { currentUser: unknown }, user: unknown) => {
    const outcome = fake.updateOutcomes.shift() ?? 'ok';
    if (outcome !== 'throw-before-set') auth.currentUser = user;
    if (outcome !== 'ok') throw new Error(`updateCurrentUser:${outcome}`);
  },
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: false }));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: { setState: vi.fn(), getState: () => ({ loadCompletions: vi.fn(), loadRituals: vi.fn(), completionOps: [] }) },
}));

import { switchToExistingAccount } from './accountSwitch';
import { refreshPendingMigrationSource, resumePendingAccountMigration } from './accountMigrationFlow';

const ritual = (id: string): Doc => ({ id, data: { title: id } });
const FACTS = { idpCredentialRequested: true, hasPendingToken: true };
let primary: { currentUser: { uid: string } | null };
let consoleError: MockInstance<typeof console.error>;
const run = () => switchToExistingAccount({ providerId: 'apple.com' } as never, 'anon-uid', primary as never, FACTS);

beforeEach(() => {
  fake.server = new Map([
    ['anon-uid', { ...empty(), rituals: ['a', 'b', 'c'].map(ritual) }],
    ['existing-uid', { ...empty(), rituals: [ritual('mine')] }],
  ]);
  fake.journal = null;
  fake.failDelete = false;
  fake.failWrite = false;
  fake.updateOutcomes = [];
  primary = { currentUser: { uid: 'anon-uid' } };
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => consoleError.mockRestore());

describe('switchToExistingAccount retried after a failed restore', () => {
  // SIM-218 review: the journal is the only full copy once a restore fails. A
  // retry used to snapshot the partly deleted source over it.
  it('puts the journalled library back first, so the destination gets all of it', async () => {
    fake.failDelete = true;
    fake.failWrite = true;
    await expect(run()).rejects.toMatchObject({ stage: 'source-delete', facts: { restoreFailed: true } });
    expect(ids(fake.server.get('anon-uid'))).toEqual(['c']);
    expect(ids((fake.journal as { snapshot: Library }).snapshot)).toEqual(['a', 'b', 'c']);

    fake.failDelete = false;
    fake.failWrite = false;
    await expect(run()).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });

    expect(ids(fake.server.get('existing-uid'))).toEqual(['a', 'b', 'c', 'mine']);
    expect(ids(fake.server.get('anon-uid'))).toEqual([]);
    expect(fake.journal).toBeNull();
  });

  it('deletes nothing and keeps the journal when that restore fails again', async () => {
    fake.failDelete = true;
    fake.failWrite = true;
    await run().catch(() => {});

    fake.failDelete = false;
    await expect(run()).rejects.toMatchObject({ stage: 'pending-journal', code: 'unavailable' });

    expect(ids(fake.server.get('anon-uid'))).toEqual(['c']);
    expect(ids((fake.journal as { snapshot: Library }).snapshot)).toEqual(['a', 'b', 'c']);
    expect(primary.currentUser?.uid).toBe('anon-uid');
  });

  it('refreshes the retained journal before a destination cold start finishes forward', async () => {
    fake.updateOutcomes = ['throw-after-set', 'throw-after-set'];
    await expect(run()).rejects.toMatchObject({ stage: 'adopt-session', facts: { restoreFailed: false } });

    fake.server.set('anon-uid', { ...empty(), rituals: ['a', 'b', 'c', 'd'].map(ritual) });
    await refreshPendingMigrationSource('anon-uid');
    await expect(resumePendingAccountMigration('existing-uid')).resolves.toBeUndefined();

    expect(ids(fake.server.get('existing-uid'))).toEqual(['a', 'b', 'c', 'd', 'mine']);
    expect(fake.journal).toBeNull();
  });

  it('refreshes the retained journal before a source-side retry settles it', async () => {
    fake.updateOutcomes = ['throw-after-set', 'throw-after-set'];
    await expect(run()).rejects.toMatchObject({ stage: 'adopt-session', facts: { restoreFailed: false } });

    fake.server.set('anon-uid', { ...empty(), rituals: ['a', 'b', 'c', 'd'].map(ritual) });
    await refreshPendingMigrationSource('anon-uid');
    await expect(resumePendingAccountMigration('anon-uid')).resolves.toBeUndefined();

    expect(ids(fake.server.get('anon-uid'))).toEqual(['a', 'b', 'c', 'd']);
    expect(fake.journal).toBeNull();
  });
});
