import { describe, it, expect } from 'vitest';
import { PACKS, PACK_RITUALS, FILTERS, Pack } from './packs';
import { inferTimeOfDay } from '../utils/ritualUtils';

describe('PACKS', () => {
  it('has 6 packs', () => {
    expect(PACKS).toHaveLength(6);
  });

  it('all packs have required fields', () => {
    const required = ['id', 'name', 'sub', 'by', 'count', 'free', 'tone', 'icon', 'rituals'];
    for (const pack of PACKS) {
      for (const field of required) {
        expect(pack).toHaveProperty(field);
      }
    }
  });

  it('all pack IDs are unique', () => {
    const ids = PACKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all pack tones are valid', () => {
    const validTones = ['morning', 'afternoon', 'evening'];
    for (const pack of PACKS) {
      expect(validTones).toContain(pack.tone);
    }
  });

  it('free packs have the free flag set true', () => {
    const freePackIds = ['slow', 'deep', 'grief'];
    for (const pack of PACKS) {
      if (freePackIds.includes(pack.id)) {
        expect(pack.free).toBe(true);
      } else {
        expect(pack.free).toBe(false);
      }
    }
  });
});

describe('PACK_RITUALS', () => {
  it('has keys matching PACKS ids', () => {
    const packIds = PACKS.map((p) => p.id);
    for (const id of packIds) {
      expect(PACK_RITUALS).toHaveProperty(id);
    }
  });

  it('each pack has the expected ritual count', () => {
    for (const pack of PACKS) {
      const rituals = PACK_RITUALS[pack.id];
      expect(rituals).toHaveLength(pack.count);
    }
  });

  it('all pack rituals have required fields', () => {
    for (const [packId, rituals] of Object.entries(PACK_RITUALS)) {
      for (const ritual of rituals) {
        expect(ritual).toMatchObject({
          n: expect.any(String),
          sub: expect.any(String),
          t: expect.any(String),
          tier: expect.any(String),
        });
      }
    }
  });

  it('all pack ritual tiers are valid', () => {
    const validTiers = ['must', 'should', 'could', 'wont'];
    for (const rituals of Object.values(PACK_RITUALS)) {
      for (const ritual of rituals) {
        expect(validTiers).toContain(ritual.tier);
      }
    }
  });

  it('free onboarding packs place their rituals in the advertised window', () => {
    for (const pack of PACKS.filter((candidate) => candidate.free)) {
      for (const ritual of PACK_RITUALS[pack.id]) {
        expect(inferTimeOfDay(ritual.t, pack.tone)).toBe(pack.tone);
      }
    }
  });
});

describe('FILTERS', () => {
  it('has 5 filter categories', () => {
    expect(FILTERS).toHaveLength(5);
  });

  it('each filter has id and label', () => {
    for (const filter of FILTERS) {
      expect(filter).toMatchObject({
        id: expect.any(String),
        label: expect.any(String),
      });
    }
  });

  it('filter IDs are unique', () => {
    const ids = FILTERS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
