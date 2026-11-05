import { describe, expect, it } from 'vitest';
import type { Ritual, Tier } from '../data/rituals';
import { SNAPSHOT_KEYS, daysBetween, installAgeBucket, installDay, snapshotCounts } from './dailySnapshot';

const ritual = (tier: Tier): Ritual => ({ id: `x${tier}`, n: 'Stretch for ten minutes', sub: '', t: '', tier, done: false });

describe('daily snapshot (goodparts-1fnw)', () => {
  it('counts rituals per part of the day and tier, with every key present', () => {
    const counts = snapshotCounts({
      morning: [ritual('must'), ritual('must'), ritual('wont')],
      afternoon: [],
      evening: [ritual('could')],
    });
    expect(Object.keys(counts)).toEqual([...SNAPSHOT_KEYS]);
    expect(counts).toMatchObject({ morning_must: 2, morning_wont: 1, evening_could: 1, afternoon_must: 0 });
    expect(Object.values(counts).every((value) => typeof value === 'number')).toBe(true);
  });

  it('buckets the install age', () => {
    expect([0, 1, 6, 7, 13, 14, 29, 30, 89, 90, 400].map(installAgeBucket))
      .toEqual(['0', '1-6', '1-6', '7-13', '7-13', '14-29', '14-29', '30-89', '30-89', '90+', '90+']);
  });

  it('counts whole days between day ids, across a daylight-saving change', () => {
    expect(daysBetween('2026-11-01', '2026-11-04')).toBe(3);
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
    expect(daysBetween('2026-11-04', '2026-11-04')).toBe(0);
    expect(daysBetween('2026-11-05', '2026-11-04')).toBe(0);
    expect(daysBetween('not-a-day', '2026-11-04')).toBe(0);
  });

  it('dates the install from the earliest completion when it is older than first sight', () => {
    expect(installDay('2026-11-04', ['2026-10-20', '2026-11-01', 'junk'])).toBe('2026-10-20');
    expect(installDay('2026-11-04', [])).toBe('2026-11-04');
  });
});
