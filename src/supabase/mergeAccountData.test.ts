import { describe, it, expect } from 'vitest';
import { mergeAccountData, type AccountSnapshot } from './mergeAccountData';
import type { Ritual } from '../data/rituals';
import type { CompletionRow } from './mappers';

// Pure, no network. Two snapshots (anon + existing) → merged set.
// Rituals = union by id (anon ids are 'x'+random, so never collide with the
// existing account's). Completions = newest-wins per (date_id,time_of_day) by
// updated_at (ISO string lexical compare). This is the client-side collision
// merge from the Task 5.1 spike decision.

const ritual = (id: string, n = id): Ritual => ({ id, n, sub: '', t: '', tier: 'must', done: false });

const completion = (
  date_id: string,
  time_of_day: CompletionRow['time_of_day'],
  completed_ids: string[],
  updated_at: string,
): CompletionRow => ({ user_id: 'u', date_id, time_of_day, completed_ids, updated_at });

const empty: AccountSnapshot = {
  rituals: { morning: [], afternoon: [], evening: [] },
  completions: [],
};

describe('mergeAccountData rituals union', () => {
  it('unions rituals per window with no duplicate ids', () => {
    const anon: AccountSnapshot = {
      rituals: { morning: [ritual('xa')], afternoon: [], evening: [ritual('xe')] },
      completions: [],
    };
    const existing: AccountSnapshot = {
      rituals: { morning: [ritual('xb')], afternoon: [ritual('xc')], evening: [] },
      completions: [],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.rituals.morning.map((r) => r.id).sort()).toEqual(['xa', 'xb']);
    expect(merged.rituals.afternoon.map((r) => r.id)).toEqual(['xc']);
    expect(merged.rituals.evening.map((r) => r.id)).toEqual(['xe']);
  });

  it('keeps existing rituals first, then appends anon-only ones in the same window', () => {
    // C1: existing is the surviving account, so its rituals lead in their given
    // order; anon-only rituals are appended after. upsertMerged re-positions by
    // array index, so this order is what lands as `position` in the DB.
    const anon: AccountSnapshot = {
      rituals: { morning: [ritual('xa1'), ritual('xa2')], afternoon: [], evening: [] },
      completions: [],
    };
    const existing: AccountSnapshot = {
      rituals: { morning: [ritual('xe1'), ritual('xe2')], afternoon: [], evening: [] },
      completions: [],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.rituals.morning.map((r) => r.id)).toEqual(['xe1', 'xe2', 'xa1', 'xa2']);
  });

  it('de-dupes a shared id (existing wins) so it appears once', () => {
    const anon: AccountSnapshot = {
      rituals: { morning: [ritual('xshared', 'anon-name')], afternoon: [], evening: [] },
      completions: [],
    };
    const existing: AccountSnapshot = {
      rituals: { morning: [ritual('xshared', 'existing-name')], afternoon: [], evening: [] },
      completions: [],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.rituals.morning).toHaveLength(1);
    expect(merged.rituals.morning[0].n).toBe('existing-name');
  });

  it('handles an empty anon side (returns existing rituals)', () => {
    const existing: AccountSnapshot = {
      rituals: { morning: [ritual('xe1')], afternoon: [], evening: [] },
      completions: [],
    };
    expect(mergeAccountData(empty, existing).rituals.morning.map((r) => r.id)).toEqual(['xe1']);
  });

  it('handles an empty existing side (returns anon rituals)', () => {
    const anon: AccountSnapshot = {
      rituals: { morning: [], afternoon: [ritual('xa1')], evening: [] },
      completions: [],
    };
    expect(mergeAccountData(anon, empty).rituals.afternoon.map((r) => r.id)).toEqual(['xa1']);
  });

  it('returns empty windows when both sides are empty', () => {
    const merged = mergeAccountData(empty, empty);
    expect(merged.rituals).toEqual({ morning: [], afternoon: [], evening: [] });
    expect(merged.completions).toEqual([]);
  });
});

describe('mergeAccountData completions newest-wins per (date_id,time_of_day)', () => {
  it('keeps the anon row when it is newer', () => {
    const anon: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'morning', ['xnew'], '2026-06-22T10:00:00Z')],
    };
    const existing: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'morning', ['xold'], '2026-06-22T09:00:00Z')],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.completions).toHaveLength(1);
    expect(merged.completions[0].completed_ids).toEqual(['xnew']);
  });

  it('keeps the existing row when it is newer (other direction)', () => {
    const anon: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'morning', ['xold'], '2026-06-22T09:00:00Z')],
    };
    const existing: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'morning', ['xnew'], '2026-06-22T11:00:00Z')],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.completions).toHaveLength(1);
    expect(merged.completions[0].completed_ids).toEqual(['xnew']);
  });

  it('treats different (date_id,time_of_day) keys as separate rows (no conflict)', () => {
    const anon: AccountSnapshot = {
      ...empty,
      completions: [
        completion('2026-06-22', 'morning', ['xa'], '2026-06-22T08:00:00Z'),
        completion('2026-06-21', 'evening', ['xb'], '2026-06-21T20:00:00Z'),
      ],
    };
    const existing: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'evening', ['xc'], '2026-06-22T21:00:00Z')],
    };
    const merged = mergeAccountData(anon, existing);
    const keys = merged.completions.map((c) => `${c.date_id}_${c.time_of_day}`).sort();
    expect(keys).toEqual(['2026-06-21_evening', '2026-06-22_evening', '2026-06-22_morning']);
  });

  it('treats a missing updated_at as oldest so the dated side wins', () => {
    const anon: AccountSnapshot = {
      ...empty,
      completions: [{ user_id: 'u', date_id: '2026-06-22', time_of_day: 'morning', completed_ids: ['xanon'] }],
    };
    const existing: AccountSnapshot = {
      ...empty,
      completions: [completion('2026-06-22', 'morning', ['xexisting'], '2026-06-22T01:00:00Z')],
    };
    const merged = mergeAccountData(anon, existing);
    expect(merged.completions[0].completed_ids).toEqual(['xexisting']);
  });
});
