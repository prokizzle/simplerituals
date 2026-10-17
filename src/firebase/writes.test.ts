import { describe, expect, it, vi } from 'vitest';

const { batchCommit, batchSet, batchUpdate, setDoc, tx } = vi.hoisted(() => ({
  tx: { remote: null as string[] | null, docs: {} as Record<string, Record<string, unknown> | null>, update: vi.fn(), delete: vi.fn() },
  setDoc: vi.fn(),
  batchCommit: vi.fn(),
  batchSet: vi.fn(),
  batchUpdate: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((...parts: string[]) => parts.join('/')),
  setDoc,
  deleteDoc: vi.fn(),
  arrayUnion: (...ids: string[]) => ({ union: ids }),
  arrayRemove: (...ids: string[]) => ({ remove: ids }),
  writeBatch: vi.fn(() => ({ set: batchSet, update: batchUpdate, commit: batchCommit })),
  runTransaction: vi.fn(async (_db: unknown, fn: (t: unknown) => Promise<unknown>) => fn({
    get: async (ref: string) => (ref in tx.docs
      ? { exists: () => tx.docs[ref] !== null, data: () => tx.docs[ref] }
      : { exists: () => tx.remote !== null, data: () => ({ completedIds: tx.remote }) }),
    update: tx.update,
    delete: tx.delete,
  })),
}));
vi.mock('./config', () => ({ db: {} }));

import { applyCompletionChangeFirebase, writeRitualOrderFirebase, writeRitualPositionsFirebase } from './writes';

const rituals = [
  { id: 'b', n: 'B', sub: '', t: '09:00', tier: 'must' as const, done: false },
  { id: 'a', n: 'A', sub: '', t: '08:00', tier: 'should' as const, done: false },
];

describe('writeRitualOrderFirebase', () => {
  it('commits every new position in one Firestore batch', async () => {
    batchSet.mockReset();
    batchCommit.mockReset().mockResolvedValue(undefined);
    await writeRitualOrderFirebase(rituals, 'morning', 'u1');
    expect(batchSet).toHaveBeenCalledTimes(2);
    expect(batchSet.mock.calls.map((call) => call[1].position)).toEqual([0, 1]);
    expect(batchCommit).toHaveBeenCalledOnce();
  });
});

describe('writeRitualPositionsFirebase (SIM-238)', () => {
  const ref = (id: string) => `[object Object]/users/u1/rituals/${id}`;

  it('updates only position, 0..n-1, for rituals still in the window, in one transaction', async () => {
    tx.docs = { [ref('b')]: { timeOfDay: 'morning' }, [ref('a')]: { timeOfDay: 'morning' } };
    tx.update.mockReset();
    await writeRitualPositionsFirebase(['b', 'a'], 'morning', 'u1');
    expect(tx.update.mock.calls).toEqual([[ref('b'), { position: 0 }], [ref('a'), { position: 1 }]]);
  });

  it('leaves a sibling another device moved or deleted alone (#1064)', async () => {
    tx.docs = { [ref('b')]: { timeOfDay: 'evening' }, [ref('c')]: null, [ref('a')]: { timeOfDay: 'morning' } };
    tx.update.mockReset();
    await writeRitualPositionsFirebase(['b', 'c', 'a'], 'morning', 'u1');
    expect(tx.update.mock.calls).toEqual([[ref('a'), { position: 2 }]]);
  });

  it('skips the round trip for an empty window', async () => {
    tx.update.mockReset();
    await writeRitualPositionsFirebase([], 'morning', 'u1');
    expect(tx.update).not.toHaveBeenCalled();
  });
});

describe('applyCompletionChangeFirebase (SIM-238)', () => {
  const change = (kind: 'add' | 'remove') => ({ uid: 'u1', dayId: '2026-10-16', window: 'morning' as const, ritualId: 'a', kind });
  const ref = '[object Object]/users/u1/completions/2026-10-16_morning';

  it('adds one id with a blind arrayUnion merge, so ids another device wrote stay', async () => {
    setDoc.mockReset();
    await applyCompletionChangeFirebase(change('add'));
    expect(setDoc).toHaveBeenCalledWith(
      ref,
      { dateId: '2026-10-16', timeOfDay: 'morning', uid: 'u1', completedIds: { union: ['a'] } },
      { merge: true },
    );
  });

  it('removes one id with arrayRemove in a transaction, leaving the others', async () => {
    tx.remote = ['x', 'a'];
    tx.update.mockReset();
    tx.delete.mockReset();
    await applyCompletionChangeFirebase(change('remove'));
    expect(tx.update).toHaveBeenCalledWith(ref, { completedIds: { remove: ['a'] } });
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('deletes the doc only when the server says the id was its last', async () => {
    tx.remote = ['a'];
    tx.update.mockReset();
    tx.delete.mockReset();
    await applyCompletionChangeFirebase(change('remove'));
    expect(tx.delete).toHaveBeenCalledWith(ref);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('writes nothing for a remove the server does not hold', async () => {
    for (const remote of [null, ['x']]) {
      tx.remote = remote;
      tx.update.mockReset();
      tx.delete.mockReset();
      await applyCompletionChangeFirebase(change('remove'));
      expect(tx.update).not.toHaveBeenCalled();
      expect(tx.delete).not.toHaveBeenCalled();
    }
  });
});
