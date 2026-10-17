import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from } }));

import {
  writeCompletionSupabase,
  writeRitualSupabase,
  writeRitualOrderSupabase,
  deleteRitualSupabase,
  writeRitualPositionsSupabase,
  applyCompletionChangeSupabase,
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

describe('writeRitualPositionsSupabase (SIM-238)', () => {
  function updater(errorFor?: string) {
    const calls: Array<{ position: number; filters: Array<[string, string]> }> = [];
    from.mockImplementation(() => ({
      update: (values: { position: number }) => {
        const entry = { position: values.position, filters: [] as Array<[string, string]> };
        calls.push(entry);
        const chain = {
          eq: (column: string, value: string) => {
            entry.filters.push([column, value]);
            return chain;
          },
          then: (resolve: (v: unknown) => void) => resolve({
            error: entry.filters.some(([, v]) => v === errorFor) ? new Error('missing') : null,
          }),
        };
        return chain;
      },
    }));
    return calls;
  }

  it('updates only position for each ritual, scoped to the user and the window it was read in', async () => {
    const calls = updater();
    await writeRitualPositionsSupabase(['b', 'a'], 'morning', 'u1');
    // A sibling another device moved to evening no longer matches time_of_day, so it keeps the
    // position its new window gave it (#1064).
    expect(calls).toEqual([
      { position: 0, filters: [['user_id', 'u1'], ['id', 'b'], ['time_of_day', 'morning']] },
      { position: 1, filters: [['user_id', 'u1'], ['id', 'a'], ['time_of_day', 'morning']] },
    ]);
  });

  it('throws when any row update fails', async () => {
    updater('a');
    await expect(writeRitualPositionsSupabase(['b', 'a'], 'morning', 'u1')).rejects.toThrow('missing');
  });
});

describe('applyCompletionChangeSupabase (SIM-238)', () => {
  type Row = { completed_ids: string[]; updated_at: string };
  // One window's row, with PostgREST's filter semantics: an update or delete only touches it while
  // every eq() matches, and reports the rows it touched.
  function table(initial: Row | null, options: { beforeSwap?: (row: Row | null) => Row | null; everySwap?: boolean; readError?: unknown } = {}) {
    const state = { row: initial, swaps: 0 };
    const matches = (filters: Record<string, string>) => (
      state.row !== null && (!('updated_at' in filters) || filters.updated_at === state.row.updated_at)
    );
    from.mockImplementation(() => ({
      select: () => {
        const q = { eq: () => q, maybeSingle: async () => ({ data: state.row && { ...state.row }, error: options.readError ?? null }) };
        return q;
      },
      insert: async (row: Row) => {
        if (options.beforeSwap) state.row = options.beforeSwap(state.row);
        if (state.row) return { error: { code: '23505' } };
        state.row = { completed_ids: row.completed_ids, updated_at: row.updated_at };
        return { error: null };
      },
      update: (values: Row) => mutation((hit) => { if (hit) state.row = values; }),
      delete: () => mutation((hit) => { if (hit) state.row = null; }),
    }));
    function mutation(apply: (hit: boolean) => void) {
      const filters: Record<string, string> = {};
      const q = {
        eq: (column: string, value: string) => { filters[column] = value; return q; },
        select: async () => {
          if (options.beforeSwap && (options.everySwap || state.swaps === 0)) state.row = options.beforeSwap(state.row);
          state.swaps += 1;
          const hit = matches(filters);
          apply(hit);
          return { data: hit ? [{ date_id: '2026-10-16' }] : [], error: null };
        },
      };
      return q;
    }
    return state;
  }
  const change = (kind: 'add' | 'remove', ritualId = 'a') => ({ uid: 'u1', dayId: '2026-10-16', window: 'morning' as const, ritualId, kind });
  const T0 = '2026-10-16T08:00:00.000Z';

  it('adds one id to the ids already there', async () => {
    const state = table({ completed_ids: ['x'], updated_at: T0 });
    await applyCompletionChangeSupabase(change('add'));
    expect(state.row?.completed_ids).toEqual(['x', 'a']);
    expect(state.row && Date.parse(state.row.updated_at)).toBeGreaterThan(Date.parse(T0));
  });

  it('inserts the row for the first completion in a window', async () => {
    const state = table(null);
    await applyCompletionChangeSupabase(change('add'));
    expect(state.row?.completed_ids).toEqual(['a']);
  });

  it('deletes the row when the removed id was its last, never leaving an empty set', async () => {
    const state = table({ completed_ids: ['a'], updated_at: T0 });
    await applyCompletionChangeSupabase(change('remove'));
    expect(state.row).toBeNull();
  });

  it('writes nothing when the change is already there', async () => {
    const state = table({ completed_ids: ['a'], updated_at: T0 });
    await applyCompletionChangeSupabase(change('add'));
    expect(state.swaps).toBe(0);
  });

  it('reads again when another device wrote between the read and the swap, so both ids survive', async () => {
    const state = table({ completed_ids: ['x'], updated_at: T0 }, {
      beforeSwap: () => ({ completed_ids: ['x', 'b'], updated_at: '2026-10-16T08:00:00.500Z' }),
    });
    await applyCompletionChangeSupabase(change('add'));
    expect(state.row?.completed_ids).toEqual(['x', 'b', 'a']);
  });

  it('a remove that raced another device keeps that device\'s completion', async () => {
    const state = table({ completed_ids: ['a'], updated_at: T0 }, {
      beforeSwap: () => ({ completed_ids: ['a', 'b'], updated_at: '2026-10-16T08:00:00.500Z' }),
    });
    await applyCompletionChangeSupabase(change('remove'));
    expect(state.row?.completed_ids).toEqual(['b']);
  });

  it('retries an insert that lost the race to create the row', async () => {
    const state = table(null, { beforeSwap: (row) => row ?? { completed_ids: ['b'], updated_at: T0 } });
    await applyCompletionChangeSupabase(change('add'));
    expect(state.row?.completed_ids).toEqual(['b', 'a']);
  });

  it('throws when the read fails', async () => {
    table(null, { readError: new Error('offline') });
    await expect(applyCompletionChangeSupabase(change('add'))).rejects.toThrow('offline');
  });

  it('gives up after repeated conflicts, so the tap stays queued as failed', async () => {
    let version = 0;
    const bump = () => {
      version += 10;
      return new Date(Date.parse(T0) + version).toISOString();
    };
    const state = table({ completed_ids: ['x'], updated_at: T0 }, {
      everySwap: true,
      beforeSwap: (row) => row && { ...row, updated_at: bump() },
    });
    await expect(applyCompletionChangeSupabase(change('add'))).rejects.toThrow('kept conflicting');
    expect(state.swaps).toBe(5);
    expect(state.row?.completed_ids).toEqual(['x']);
  });
});
