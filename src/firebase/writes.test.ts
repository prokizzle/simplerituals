import { describe, expect, it, vi } from 'vitest';

const { batchCommit, batchSet } = vi.hoisted(() => ({
  batchCommit: vi.fn(),
  batchSet: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((...parts: string[]) => parts.join('/')),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(() => ({ set: batchSet, commit: batchCommit })),
}));
vi.mock('./config', () => ({ db: {} }));

import { writeRitualOrderFirebase } from './writes';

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
