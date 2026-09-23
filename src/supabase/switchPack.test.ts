import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from } }));

import { executeSwitchToPackSupabase } from './switchPack';
import { Ritual, TimeOfDay } from '../data/rituals';
import { PACK_RITUALS } from '../data/packs';
import { PACKS } from '../data/packs';

// Records every (table, op) the impl performs, in order, so the crash-safe
// sequencing — the new-ritual upsert, then profile, then the old-row delete —
// is asserted. Rows/filters are captured so "one statement, not N" is provable.
const calls: string[] = [];
const upsertArgs: { table: string; payload: unknown; opts: unknown }[] = [];
const deleteFilters: { column: string; value: unknown }[] = [];

// Errors keyed by `${table}:${op}`, so a test can fail exactly one step.
let errors: Record<string, unknown> = {};

function chain(table: string, op: string) {
  const error = errors[`${table}:${op}`] ?? null;
  const thenable: Record<string, unknown> = {
    eq(column: string, value: unknown) {
      deleteFilters.push({ column, value });
      return thenable;
    },
    in(column: string, value: unknown) {
      deleteFilters.push({ column, value });
      return thenable;
    },
    then(onFulfilled: (v: unknown) => unknown) {
      return Promise.resolve({ error }).then(onFulfilled);
    },
  };
  return thenable;
}

function tableApi(table: string) {
  return {
    upsert: (payload: unknown, opts: unknown) => {
      calls.push(`${table}:upsert`);
      upsertArgs.push({ table, payload, opts });
      return chain(table, 'upsert');
    },
    delete: () => {
      calls.push(`${table}:delete`);
      return chain(table, 'delete');
    },
  };
}

beforeEach(() => {
  calls.length = 0;
  upsertArgs.length = 0;
  deleteFilters.length = 0;
  errors = {};
  from.mockReset();
  from.mockImplementation((t: string) => tableApi(t));
});

const PACK = PACKS.find((p) => p.id === 'slow')!;

// Multiple stale rituals across windows so the cleanup is proven to cover every
// window, not just a single coincidental one.
const current: Record<TimeOfDay, Ritual[]> = {
  morning: [{ id: 'old1', n: 'Old', sub: '', t: '07:00', tier: 'must', done: false }],
  afternoon: [{ id: 'old2', n: 'Old2', sub: '', t: '13:00', tier: 'should', done: false }],
  evening: [{ id: 'old3', n: 'Old3', sub: '', t: '20:00', tier: 'could', done: false }],
};

describe('executeSwitchToPackSupabase', () => {
  it('returns the new rituals bucketed by window and the new activePackId', async () => {
    const res = await executeSwitchToPackSupabase(PACK, 'u1', current);
    expect(res.activePackId).toBe('slow');
    const total =
      res.rituals.morning.length + res.rituals.afternoon.length + res.rituals.evening.length;
    expect(total).toBe(PACK_RITUALS.slow.length);
  });

  it('writes the new pack in ONE bulk upsert, before profile, deleting old rows last', async () => {
    await executeSwitchToPackSupabase(PACK, 'u1', current);
    // One statement for the whole pack: a per-ritual loop committed as it went,
    // so a mid-loop failure left a partial pack behind and retries duplicated.
    expect(calls).toEqual(['rituals:upsert', 'profile:upsert', 'rituals:delete']);
    const bulk = upsertArgs[0];
    expect(Array.isArray(bulk.payload)).toBe(true);
    expect((bulk.payload as unknown[]).length).toBe(PACK_RITUALS.slow.length);
    expect(bulk.opts).toEqual({ onConflict: 'user_id,id' });
  });

  it('numbers positions per window, starting at 0 in each', async () => {
    const res = await executeSwitchToPackSupabase(PACK, 'u1', current);
    const rows = upsertArgs[0].payload as { time_of_day: TimeOfDay; position: number }[];
    for (const window of ['morning', 'afternoon', 'evening'] as TimeOfDay[]) {
      const positions = rows.filter((r) => r.time_of_day === window).map((r) => r.position);
      expect(positions).toEqual(res.rituals[window].map((_, i) => i));
    }
  });

  it('deletes every stale ritual in one scoped statement', async () => {
    await executeSwitchToPackSupabase(PACK, 'u1', current);
    expect(deleteFilters).toEqual([
      { column: 'user_id', value: 'u1' },
      { column: 'id', value: ['old1', 'old2', 'old3'] },
    ]);
  });

  it('skips the delete entirely when there is nothing stale', async () => {
    await executeSwitchToPackSupabase(PACK, 'u1', { morning: [], afternoon: [], evening: [] });
    expect(calls).toEqual(['rituals:upsert', 'profile:upsert']);
  });

  it('throws and writes nothing when the pack has no rituals', async () => {
    const emptyPack = { ...PACK, id: 'does-not-exist' };
    await expect(executeSwitchToPackSupabase(emptyPack, 'u1', current)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it('throws if the new-ritual upsert errors, leaving old data untouched', async () => {
    errors = { 'rituals:upsert': { message: 'boom' } };
    await expect(executeSwitchToPackSupabase(PACK, 'u1', current)).rejects.toEqual({
      message: 'boom',
    });
    // Neither the profile nor the cleanup ran: the old pack is still whole.
    expect(calls).toEqual(['rituals:upsert']);
  });

  it('rolls the inserted rituals back and throws when the profile upsert errors', async () => {
    errors = { 'profile:upsert': { message: 'profile down' } };
    await expect(executeSwitchToPackSupabase(PACK, 'u1', current)).rejects.toEqual({
      message: 'profile down',
    });
    // The bulk upsert already committed. Leaving it left BOTH packs readable
    // while the profile still named the old one, and every retry minted fresh
    // ids and added another copy — so the insert is undone before the throw.
    expect(calls).toEqual(['rituals:upsert', 'profile:upsert', 'rituals:delete']);
    const rolledBack = deleteFilters.at(-1);
    const inserted = (upsertArgs[0].payload as { id: string }[]).map((row) => row.id);
    expect(rolledBack).toEqual({ column: 'id', value: inserted });
    // The old rows were never touched: the stale cleanup never ran.
    expect(inserted).not.toContain('old1');
    expect(deleteFilters.filter((f) => f.column === 'id')).toHaveLength(1);
  });

  it('still surfaces the profile error when the rollback itself fails', async () => {
    errors = { 'profile:upsert': { message: 'profile down' }, 'rituals:delete': { message: 'rollback down' } };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The cause the caller needs is the profile failure, not the cleanup's.
    await expect(executeSwitchToPackSupabase(PACK, 'u1', current)).rejects.toEqual({
      message: 'profile down',
    });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('throws if the old-ritual delete errors instead of reporting success', async () => {
    errors = { 'rituals:delete': { message: 'delete down' } };
    await expect(executeSwitchToPackSupabase(PACK, 'u1', current)).rejects.toEqual({
      message: 'delete down',
    });
  });
});
