import { describe, expect, it, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
import type { Ritual, Tier, TimeOfDay } from '../data/rituals';
import { isDayComplete } from './dayCompletion';

const ritual = (id: string, done: boolean, tier: Tier = 'must'): Ritual => ({
  id, n: `Ritual ${id}`, sub: '', t: '', tier, done,
});

const day = (parts: Partial<Record<TimeOfDay, Ritual[]>>): Record<TimeOfDay, Ritual[]> => ({
  morning: [], afternoon: [], evening: [], ...parts,
});

describe('isDayComplete', () => {
  it('is false for a day with nothing counted', () => {
    expect(isDayComplete(day({}), true, true)).toBe(false);
    expect(isDayComplete(day({ morning: [ritual('a', false, 'wont')] }), true, true)).toBe(false);
  });

  it('is true when every open part of the day with a counted ritual is clear', () => {
    const rituals = day({
      morning: [ritual('a', true), ritual('b', false, 'wont')],
      evening: [ritual('c', true)],
    });
    expect(isDayComplete(rituals, true, true)).toBe(true);
  });

  it('is false while any open part of the day still has one to do', () => {
    const rituals = day({ morning: [ritual('a', true)], afternoon: [ritual('b', false)] });
    expect(isDayComplete(rituals, true, true)).toBe(false);
  });

  it('ignores locked parts of the day for a free user', () => {
    const rituals = day({ morning: [ritual('a', true)], afternoon: [ritual('b', false)] });
    expect(isDayComplete(rituals, false, true)).toBe(true);
    expect(isDayComplete(rituals, false, false)).toBe(false);
  });
});
