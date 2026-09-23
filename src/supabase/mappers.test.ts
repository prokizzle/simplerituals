import { describe, it, expect } from 'vitest';
import { rowToRitual, ritualToRow, rowToCompletion } from './mappers';

describe('ritualToRow', () => {
  it('renames model fields to snake_case columns', () => {
    const row = ritualToRow(
      { id: 'x1', n: 'Stretch', sub: 'gently', t: '7:00', tier: 'must', done: true },
      'morning',
      2,
      'u1',
    );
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
  });
});

describe('rowToRitual', () => {
  it('maps back to the model with done=false', () => {
    expect(
      rowToRitual({
        id: 'x1',
        user_id: 'u1',
        title: 'Stretch',
        subtitle: 'gently',
        display_time: '7:00',
        tier: 'must',
        time_of_day: 'morning',
        position: 2,
        list_id: 'default-morning',
        created_at: '2026-06-22T00:00:00Z',
      }),
    ).toEqual({ id: 'x1', n: 'Stretch', sub: 'gently', t: '7:00', tier: 'must', done: false });
  });

  it('normalizes a legacy untimed value to an empty display time', () => {
    const ritual = rowToRitual({
      id: 'x1',
      user_id: 'u1',
      title: 'Stretch',
      subtitle: 'gently',
      display_time: '\u2014',
      tier: 'must',
      time_of_day: 'morning',
      position: 2,
      list_id: 'default-morning',
    });
    expect(ritual.t).toBe('');
  });
});

describe('rowToCompletion', () => {
  it('normalizes a YYYY-MM-DD date_id and maps fields', () => {
    expect(
      rowToCompletion({
        user_id: 'u1',
        date_id: '2026-06-22',
        time_of_day: 'evening',
        completed_ids: ['x1'],
        updated_at: '',
      }),
    ).toEqual({ dateId: '2026-06-22', timeOfDay: 'evening', completedIds: ['x1'] });
  });

  it('normalizes a full timestamp date_id to YYYY-MM-DD only', () => {
    // Postgres may serialize the `date` column as a full timestamp — still must
    // yield the date only so statsUtils' string math is untouched.
    expect(
      rowToCompletion({
        user_id: 'u1',
        date_id: '2026-06-22T00:00:00+00:00',
        time_of_day: 'evening',
        completed_ids: [],
        updated_at: '',
      }).dateId,
    ).toBe('2026-06-22');
  });

  it('defaults a null completed_ids to an empty array', () => {
    expect(
      rowToCompletion({
        user_id: 'u1',
        date_id: '2026-06-22',
        time_of_day: 'morning',
        completed_ids: null,
        updated_at: '',
      }).completedIds,
    ).toEqual([]);
  });
});
