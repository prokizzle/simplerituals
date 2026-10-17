import { describe, it, expect } from 'vitest';
import {
  getTodayId,
  ritualToDTO,
  dtoToRitual,
  inferTimeOfDay,
  flipRitualDone,
  postponeWithinTier,
  collectCompletedIds,
  applyCompletions,
} from './ritualUtils';
import type { Ritual, TimeOfDay } from '../data/rituals';

const makeRitual = (overrides: Partial<Ritual> = {}): Ritual => ({
  id: 'r1',
  n: 'Test ritual',
  sub: 'sub',
  t: '08:00',
  tier: 'must',
  done: false,
  ...overrides,
});

describe('getTodayId', () => {
  it('returns YYYY-MM-DD format', () => {
    const result = getTodayId();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches today date', () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    expect(getTodayId()).toBe(`${y}-${m}-${d}`);
  });
});

describe('ritualToDTO', () => {
  it('maps ritual fields correctly and does not persist done', () => {
    const ritual = makeRitual({ id: 'abc', n: 'Wake up', sub: 'gently', t: '07:00', tier: 'must', done: true });
    const dto = ritualToDTO(ritual, 'morning', 0, 'uid1');
    expect(dto.id).toBe('abc');
    expect(dto.title).toBe('Wake up');
    expect(dto.subtitle).toBe('gently');
    expect(dto.displayTime).toBe('07:00');
    expect(dto.tier).toBe('must');
    expect('done' in dto).toBe(false);
    expect(dto.timeOfDay).toBe('morning');
    expect(dto.position).toBe(0);
    expect(dto.listId).toBe('default-morning');
    expect(dto.uid).toBe('uid1');
  });
});

describe('dtoToRitual', () => {
  it('maps DTO fields back to ritual and always hydrates done false', () => {
    const dto = {
      id: 'abc', title: 'Wake up', subtitle: 'gently',
      displayTime: '07:00', tier: 'must' as const,
      timeOfDay: 'morning' as const, position: 0, listId: 'default-morning', uid: 'uid1',
    };
    const ritual = dtoToRitual(dto);
    expect(ritual.id).toBe('abc');
    expect(ritual.n).toBe('Wake up');
    expect(ritual.sub).toBe('gently');
    expect(ritual.t).toBe('07:00');
    expect(ritual.tier).toBe('must');
    expect(ritual.done).toBe(false);
  });

  it('normalizes a legacy untimed value to an empty display time', () => {
    const dto = {
      id: 'abc', title: 'Wake up', subtitle: 'gently',
      displayTime: '\u2014', tier: 'must' as const,
      timeOfDay: 'morning' as const, position: 0, listId: 'default-morning', uid: 'uid1',
    };
    expect(dtoToRitual(dto).t).toBe('');
  });
});

describe('applyCompletions', () => {
  const base = (): Record<TimeOfDay, Ritual[]> => ({
    morning: [makeRitual({ id: 'm1' }), makeRitual({ id: 'm2' })],
    afternoon: [makeRitual({ id: 'a1' })],
    evening: [],
  });

  it('marks only rituals whose id is in the window completion set', () => {
    const result = applyCompletions(base(), { morning: ['m2'], afternoon: [], evening: [] });
    expect(result.morning.find((r) => r.id === 'm1')!.done).toBe(false);
    expect(result.morning.find((r) => r.id === 'm2')!.done).toBe(true);
    expect(result.afternoon[0].done).toBe(false);
  });

  it('treats a missing window as no completions', () => {
    const result = applyCompletions(base(), { morning: [], afternoon: [], evening: [] });
    expect(result.morning.every((r) => !r.done)).toBe(true);
  });

  it('does not mutate the input rituals', () => {
    const input = base();
    applyCompletions(input, { morning: ['m1'], afternoon: [], evening: [] });
    expect(input.morning[0].done).toBe(false);
  });
});

describe('inferTimeOfDay', () => {
  it('returns packTone when no time is set', () => {
    expect(inferTimeOfDay('', 'evening')).toBe('evening');
  });

  it('returns morning for 6-11', () => {
    expect(inferTimeOfDay('06:00', 'morning')).toBe('morning');
    expect(inferTimeOfDay('11:59', 'morning')).toBe('morning');
  });

  it('returns afternoon for 12-18', () => {
    expect(inferTimeOfDay('12:00', 'morning')).toBe('afternoon');
    expect(inferTimeOfDay('18:59', 'morning')).toBe('afternoon');
  });

  it('returns evening for 19+', () => {
    expect(inferTimeOfDay('19:00', 'morning')).toBe('evening');
    expect(inferTimeOfDay('23:00', 'morning')).toBe('evening');
  });
});

describe('flipRitualDone', () => {
  it('toggles the matching ritual', () => {
    const list = [makeRitual({ id: 'r1', done: false }), makeRitual({ id: 'r2', done: true })];
    const result = flipRitualDone(list, 'r1');
    expect(result[0].done).toBe(true);
    expect(result[1].done).toBe(true);
  });

  it('returns same reference for non-matching id', () => {
    const list = [makeRitual({ id: 'r1', done: false })];
    const result = flipRitualDone(list, 'unknown');
    expect(result[0].done).toBe(false);
  });

  it('does not mutate original list', () => {
    const list = [makeRitual({ id: 'r1', done: false })];
    flipRitualDone(list, 'r1');
    expect(list[0].done).toBe(false);
  });
});

describe('postponeWithinTier', () => {
  const ids = (list: Ritual[]) => list.map((r) => r.id);

  it('moves a ritual to the end of its own tier, not the end of the window', () => {
    const list = [
      makeRitual({ id: 'm1', tier: 'must' }),
      makeRitual({ id: 'm2', tier: 'must' }),
      makeRitual({ id: 's', tier: 'should' }),
      makeRitual({ id: 'c', tier: 'could' }),
    ];
    expect(ids(postponeWithinTier(list, 'm1'))).toEqual(['m2', 'm1', 's', 'c']);
  });

  it('writes the window back in tier order, so stored order matches what Today shows', () => {
    const list = [
      makeRitual({ id: 's', tier: 'should' }),
      makeRitual({ id: 'c', tier: 'could' }),
      makeRitual({ id: 'm1', tier: 'must' }),
      makeRitual({ id: 'm2', tier: 'must' }),
    ];
    expect(ids(postponeWithinTier(list, 'm1'))).toEqual(['m2', 'm1', 's', 'c']);
  });

  it('goes after done rituals of the same tier', () => {
    const list = [
      makeRitual({ id: 'm1', tier: 'must' }),
      makeRitual({ id: 'm2', tier: 'must' }),
      makeRitual({ id: 'm3', tier: 'must', done: true }),
    ];
    expect(ids(postponeWithinTier(list, 'm1'))).toEqual(['m2', 'm3', 'm1']);
  });

  it('is a no-op (same reference) when nothing else in the tier is open', () => {
    const list = [
      makeRitual({ id: 'm1', tier: 'must' }),
      makeRitual({ id: 'm2', tier: 'must', done: true }),
      makeRitual({ id: 's', tier: 'should' }),
    ];
    expect(postponeWithinTier(list, 'm1')).toBe(list);
  });

  it('is a no-op for the only open ritual in the window', () => {
    const list = [makeRitual({ id: 'm1' }), makeRitual({ id: 'w', tier: 'wont' })];
    expect(postponeWithinTier(list, 'm1')).toBe(list);
  });

  it('returns the same reference when the id is unknown', () => {
    const list = [makeRitual({ id: 'r1' })];
    expect(postponeWithinTier(list, 'unknown')).toBe(list);
  });

  it('does not mutate the original list', () => {
    const list = [makeRitual({ id: 'a' }), makeRitual({ id: 'b' })];
    postponeWithinTier(list, 'a');
    expect(ids(list)).toEqual(['a', 'b']);
  });
});

describe('collectCompletedIds', () => {
  it('returns ids of done rituals', () => {
    const list = [
      makeRitual({ id: 'r1', done: true }),
      makeRitual({ id: 'r2', done: false }),
      makeRitual({ id: 'r3', done: true }),
    ];
    expect(collectCompletedIds(list)).toEqual(['r1', 'r3']);
  });

  it('returns empty array when none done', () => {
    const list = [makeRitual({ done: false })];
    expect(collectCompletedIds(list)).toEqual([]);
  });
});
