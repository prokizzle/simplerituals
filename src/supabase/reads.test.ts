import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTodayDateId } from '../utils/dateUtils';

const { from, report } = vi.hoisted(() => ({ from: vi.fn(), report: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from } }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: (...a: unknown[]) => report(...a) }));
// getTodayDateId is real (pure) — ../utils/dateUtils stays unmocked.

import { fetchRitualsSupabase, fetchCompletionsSupabase } from './reads';

// A chainable, thenable query builder returning fixed rows. `select`/`eq` return
// `this`; awaiting the builder yields { data: rows, error }; `maybeSingle()`
// yields { data: single ?? null, error } — mirrors @supabase/supabase-js.
function builder(rows: unknown[], single?: unknown) {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.eq = () => b;
  b.maybeSingle = async () => ({ data: single ?? null, error: null });
  b.then = (res: (v: unknown) => void) => res({ data: rows, error: null });
  return b;
}

beforeEach(() => {
  from.mockReset();
  report.mockReset();
});

describe('fetchRitualsSupabase', () => {
  // SIM-206: the same boundary check as the Firestore read.
  it('skips a malformed row, a missing field and an unknown window, and reports them once', async () => {
    const row = { id: 'kept', user_id: 'u', title: 'A', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 0, list_id: 'default-morning' };
    const { tier: _tier, ...noTier } = row;
    from.mockImplementation((table: string) =>
      table === 'rituals'
        ? builder([row, null, { ...noTier, id: 'no-tier' }, { ...row, id: 'night', time_of_day: 'night' }])
        : builder([], null));

    const res = await fetchRitualsSupabase('u');

    expect(res.rituals.morning.map((r) => r.id)).toEqual(['kept']);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('Ritual read-back skipped malformed rows', expect.any(Error), {
      backend: 'supabase', skipped: 3, failedChecks: 'document,tier,time_of_day',
    });
  });

  it('buckets by window, sorts by position, defaults pack slow', async () => {
    from.mockImplementation((table: string) =>
      table === 'rituals'
        ? builder([
            { id: 'a', user_id: 'u', title: 'B', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 1, list_id: 'default-morning' },
            { id: 'b', user_id: 'u', title: 'A', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 0, list_id: 'default-morning' },
          ])
        : builder([], null)); // profile empty → default slow
    const res = await fetchRitualsSupabase('u');
    expect(res.rituals.morning.map((r) => r.id)).toEqual(['b', 'a']); // sorted by position asc
    expect(res.rituals.morning[0]).toEqual({ id: 'b', n: 'A', sub: '', t: '', tier: 'must', done: false });
    expect(res.rituals.afternoon).toEqual([]);
    expect(res.rituals.evening).toEqual([]);
    expect(res.activePackId).toBe('slow');
  });

  it('reads the active pack id from the profile row', async () => {
    from.mockImplementation((table: string) =>
      table === 'rituals' ? builder([]) : builder([], { active_pack_id: 'fast' }));
    const res = await fetchRitualsSupabase('u');
    expect(res.activePackId).toBe('fast');
  });

  it('keeps loading rituals (pack defaults slow) when the profile read rejects', async () => {
    // Best-effort parity with Firebase: a profile-query rejection must not fail
    // the whole load.
    from.mockImplementation((table: string) => {
      if (table === 'rituals') {
        return builder([
          { id: 'a', user_id: 'u', title: 'A', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 0, list_id: 'default-morning' },
        ]);
      }
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.maybeSingle = async () => { throw new Error('network'); };
      return b;
    });
    const res = await fetchRitualsSupabase('u');
    expect(res.rituals.morning.map((r) => r.id)).toEqual(['a']);
    expect(res.activePackId).toBe('slow');
  });

  it('throws when the rituals query errors', async () => {
    from.mockImplementation(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.then = (res: (v: unknown) => void) => res({ data: null, error: { message: 'boom' } });
      return b;
    });
    await expect(fetchRitualsSupabase('u')).rejects.toBeTruthy();
  });
});

describe('fetchCompletionsSupabase', () => {
  it('kept-if-any is sticky; today overlay per window', async () => {
    const today = getTodayDateId();
    // today: morning has ids (kept), evening empty (must NOT downgrade the day).
    // past day: empty window → missed.
    from.mockImplementation(() =>
      builder([
        { user_id: 'u', date_id: today, time_of_day: 'morning', completed_ids: ['m1', 'm2'], updated_at: '' },
        { user_id: 'u', date_id: today, time_of_day: 'evening', completed_ids: [], updated_at: '' },
        { user_id: 'u', date_id: '2026-01-01', time_of_day: 'morning', completed_ids: [], updated_at: '' },
      ]));
    const res = await fetchCompletionsSupabase('u');
    expect(res.byDate[today]).toBe('kept'); // empty evening row processed after must not downgrade
    expect(res.byDate['2026-01-01']).toBe('missed');
    expect(res.today.morning).toEqual(['m1', 'm2']);
    expect(res.today.evening).toEqual([]);
    expect(res.today.afternoon).toEqual([]);
  });

  it('does not overlay completions from days other than today', async () => {
    from.mockImplementation(() =>
      builder([
        { user_id: 'u', date_id: '2025-12-31', time_of_day: 'morning', completed_ids: ['old'], updated_at: '' },
      ]));
    const res = await fetchCompletionsSupabase('u');
    expect(res.today.morning).toEqual([]);
    expect(res.byDate['2025-12-31']).toBe('kept');
  });

  it('throws when the completions query errors', async () => {
    from.mockImplementation(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.then = (res: (v: unknown) => void) => res({ data: null, error: { message: 'boom' } });
      return b;
    });
    await expect(fetchCompletionsSupabase('u')).rejects.toBeTruthy();
  });
});
