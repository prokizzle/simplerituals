import { describe, it, expect } from 'vitest';
import {
  TIMES,
  windowForClock,
  TIERS,
  RITUALS_INITIAL,
  TIER_ORDER,
  Tier,
  TimeOfDay,
} from './rituals';

describe('RITUALS_INITIAL', () => {
  const timeKeys: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

  it('has all three time-of-day keys', () => {
    for (const key of timeKeys) {
      expect(RITUALS_INITIAL).toHaveProperty(key);
    }
  });

  it('each time-of-day has at least one ritual', () => {
    for (const key of timeKeys) {
      expect(RITUALS_INITIAL[key].length).toBeGreaterThan(0);
    }
  });

  it('all rituals have required fields', () => {
    for (const key of timeKeys) {
      for (const ritual of RITUALS_INITIAL[key]) {
        expect(ritual).toMatchObject({
          id: expect.any(String),
          n: expect.any(String),
          sub: expect.any(String),
          t: expect.any(String),
          tier: expect.any(String),
          done: expect.any(Boolean),
        });
        expect(ritual.id.length).toBeGreaterThan(0);
      }
    }
  });

  it('all ritual ids are unique across all times', () => {
    const ids = timeKeys.flatMap((k) => RITUALS_INITIAL[k].map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all tiers are valid Tier values', () => {
    const validTiers: Tier[] = ['must', 'should', 'could', 'wont'];
    for (const key of timeKeys) {
      for (const ritual of RITUALS_INITIAL[key]) {
        expect(validTiers).toContain(ritual.tier);
      }
    }
  });
});

describe('TIMES', () => {
  const timeKeys: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

  it('has all three time-of-day keys', () => {
    for (const key of timeKeys) {
      expect(TIMES).toHaveProperty(key);
    }
  });

  it('each time config has required fields', () => {
    const required = ['label', 'sub', 'greeting', 'skyTop', 'skyMid', 'skyBot', 'sun', 'copy'];
    for (const key of timeKeys) {
      for (const field of required) {
        expect(TIMES[key]).toHaveProperty(field);
        expect(typeof TIMES[key][field as keyof (typeof TIMES)[typeof key]]).toBe('string');
      }
    }
  });
});

describe('TIERS', () => {
  it('has exactly four tiers', () => {
    expect(Object.keys(TIERS)).toHaveLength(4);
  });

  it('must tier has weight 1.0', () => {
    expect(TIERS.must.weight).toBe(1.0);
  });

  it('should tier has weight 0.7', () => {
    expect(TIERS.should.weight).toBe(0.7);
  });

  it('could tier has weight 0.4', () => {
    expect(TIERS.could.weight).toBe(0.4);
  });

  it('wont tier has weight 0.0', () => {
    expect(TIERS.wont.weight).toBe(0.0);
  });

  it('weights are in descending order', () => {
    const weights = TIER_ORDER.map((t) => TIERS[t].weight);
    for (let i = 1; i < weights.length; i++) {
      expect(weights[i]).toBeLessThan(weights[i - 1]);
    }
  });

  it('all tiers have label, sub, and mark', () => {
    for (const tier of Object.values(TIERS)) {
      expect(tier.label).toBeTruthy();
      expect(tier.sub).toBeTruthy();
      expect(tier.mark).toBeTruthy();
    }
  });
});

describe('TIER_ORDER', () => {
  it('is must, should, could, wont', () => {
    expect(TIER_ORDER).toEqual(['must', 'should', 'could', 'wont']);
  });
});

describe('windowForClock (SIM-238)', () => {
  const at = (hour: number, minute = 0) => windowForClock(new Date(2026, 9, 16, hour, minute));

  it('opens on the window whose start has most recently passed', () => {
    expect(at(6)).toBe('morning');
    expect(at(10, 30)).toBe('morning');
    expect(at(11, 59)).toBe('morning');
    expect(at(12)).toBe('afternoon');
    expect(at(18, 59)).toBe('afternoon');
    expect(at(19)).toBe('evening');
    expect(at(23, 59)).toBe('evening');
  });

  it('opens on morning after midnight, when the day has rolled over', () => {
    expect(at(0)).toBe('morning');
    expect(at(5, 59)).toBe('morning');
  });
});
