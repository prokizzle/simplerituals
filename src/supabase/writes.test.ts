import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from } }));

import {
  writeCompletionSupabase,
  writeRitualSupabase,
  writeRitualOrderSupabase,
  deleteRitualSupabase,
} from './writes';
import type { Ritual } from '../data/rituals';

// Chainable write builder. `upsert` resolves the awaited promise directly;
// `delete().eq().eq().eq()` chains eq() returning `this`, then awaits to
// { error }. Spies are captured per-call so tests can assert which path ran.
function builder(error: unknown = null) {
  const upsert = vi.fn(async (_row: unknown, _opts?: unknown) => ({ error }));
  const eq = vi.fn(function chain() {
    return chained;
  });
  const del = vi.fn(() => chained);
  const chained: Record<string, unknown> = { eq };
  // Awaiting the delete chain resolves to { error }.
  (chained as { then: unknown }).then = (res: (v: unknown) => void) => res({ error });
  return { upsert, delete: del, eq, _chained: chained };
}

beforeEach(() => from.mockReset());

describe('writeCompletionSupabase', () => {
  it('upserts on the composite conflict key when completedIds is non-empty', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await writeCompletionSupabase('u1', '2026-06-22', 'morning', ['x1', 'x2']);
    expect(from).toHaveBeenCalledWith('completions');
    expect(b.upsert).toHaveBeenCalledTimes(1);
    expect(b.delete).not.toHaveBeenCalled();
    const [row, opts] = b.upsert.mock.calls[0];
    expect(row).toMatchObject({
      user_id: 'u1',
      date_id: '2026-06-22',
      time_of_day: 'morning',
      completed_ids: ['x1', 'x2'],
    });
    expect(opts).toEqual({ onConflict: 'user_id,date_id,time_of_day' });
  });

  // THE highest-value test of the phase: an emptied window must DELETE the row,
  // never upsert '{}', so the day reverts to no-record (not a false 'missed').
  it('DELETES (never upserts) when completedIds is empty', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await writeCompletionSupabase('u1', '2026-06-22', 'evening', []);
    expect(b.delete).toHaveBeenCalledTimes(1);
    expect(b.upsert).not.toHaveBeenCalled();
    // Scoped to exactly the composite key (user_id, date_id, time_of_day).
    expect(b.eq).toHaveBeenCalledWith('user_id', 'u1');
    expect(b.eq).toHaveBeenCalledWith('date_id', '2026-06-22');
    expect(b.eq).toHaveBeenCalledWith('time_of_day', 'evening');
  });

  it('throws when the upsert errors', async () => {
    from.mockReturnValue(builder({ message: 'boom' }));
    await expect(writeCompletionSupabase('u1', '2026-06-22', 'morning', ['x1'])).rejects.toBeTruthy();
  });

  it('throws when the delete errors', async () => {
    from.mockReturnValue(builder({ message: 'boom' }));
    await expect(writeCompletionSupabase('u1', '2026-06-22', 'morning', [])).rejects.toBeTruthy();
  });
});

const ritual: Ritual = { id: 'x1', n: 'Stretch', sub: 'gently', t: '7:00', tier: 'must', done: true };

describe('writeRitualSupabase', () => {
  it('upserts the snake_case row on conflict user_id,id (done never stored)', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await writeRitualSupabase(ritual, 'morning', 2, 'u1');
    expect(from).toHaveBeenCalledWith('rituals');
    expect(b.upsert).toHaveBeenCalledTimes(1);
    const [row, opts] = b.upsert.mock.calls[0];
    expect(row).toEqual({
      id: 'x1',
      user_id: 'u1',
      title: 'Stretch',
      subtitle: 'gently',
      display_time: '7:00',
      tier: 'must',
      time_of_day: 'morning',
      position: 2,
      list_id: 'default-morning',
    });
    expect(opts).toEqual({ onConflict: 'user_id,id' });
  });

  it('throws when the upsert errors', async () => {
    from.mockReturnValue(builder({ message: 'boom' }));
    await expect(writeRitualSupabase(ritual, 'morning', 0, 'u1')).rejects.toBeTruthy();
  });
});

describe('deleteRitualSupabase', () => {
  it('deletes the row scoped to user_id and id', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await deleteRitualSupabase('u1', 'x1');
    expect(b.delete).toHaveBeenCalledTimes(1);
    expect(b.eq).toHaveBeenCalledWith('user_id', 'u1');
    expect(b.eq).toHaveBeenCalledWith('id', 'x1');
  });

  it('throws when the delete errors', async () => {
    from.mockReturnValue(builder({ message: 'boom' }));
    await expect(deleteRitualSupabase('u1', 'x1')).rejects.toBeTruthy();
  });
});

describe('writeRitualOrderSupabase', () => {
  const second: Ritual = { id: 'x2', n: 'Walk', sub: '', t: '8:00', tier: 'should', done: false };

  it('sends the whole window as ONE upsert, positions renumbered from 0', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await writeRitualOrderSupabase([second, ritual], 'morning', 'u1');
    // One statement, not one per ritual: a fan-out that half-failed left the
    // remote partially reordered after the store had rolled the local list back.
    expect(b.upsert).toHaveBeenCalledTimes(1);
    const [rows, opts] = b.upsert.mock.calls[0];
    expect((rows as { id: string; position: number }[]).map((r) => [r.id, r.position])).toEqual([
      ['x2', 0],
      ['x1', 1],
    ]);
    expect(opts).toEqual({ onConflict: 'user_id,id' });
  });

  it('skips the round trip when the window is empty', async () => {
    const b = builder();
    from.mockReturnValue(b);
    await writeRitualOrderSupabase([], 'morning', 'u1');
    expect(from).not.toHaveBeenCalled();
  });

  it('throws when the bulk upsert errors', async () => {
    from.mockReturnValue(builder({ message: 'boom' }));
    await expect(writeRitualOrderSupabase([ritual], 'morning', 'u1')).rejects.toBeTruthy();
  });
});
