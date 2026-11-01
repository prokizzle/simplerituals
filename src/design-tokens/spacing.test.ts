import { describe, it, expect } from 'vitest';
import { Spacing, Radius, HitTarget } from './spacing';

describe('Spacing', () => {
  it('all spacing values are positive numbers', () => {
    for (const [key, value] of Object.entries(Spacing)) {
      expect(value, `${key} should be positive`).toBeGreaterThan(0);
      expect(typeof value).toBe('number');
    }
  });

  it('has expected keys', () => {
    expect(Spacing).toHaveProperty('xxs');
    expect(Spacing).toHaveProperty('xs');
    expect(Spacing).toHaveProperty('sm');
    expect(Spacing).toHaveProperty('md');
    expect(Spacing).toHaveProperty('lg');
    expect(Spacing).toHaveProperty('xl');
  });
});

describe('Radius', () => {
  it('all radius values are positive numbers', () => {
    for (const [key, value] of Object.entries(Radius)) {
      expect(value, `${key} should be positive`).toBeGreaterThan(0);
      expect(typeof value).toBe('number');
    }
  });

  it('pill radius is very large', () => {
    expect(Radius.pill).toBe(999);
  });

  // SIM-197: the one radius set components use. Each step is a distinct size, smallest first.
  it('is a ladder of five corner sizes plus the pill', () => {
    const ladder = [Radius.xs, Radius.sm, Radius.md, Radius.lg, Radius.xl, Radius.pill];
    expect(ladder).toEqual([8, 12, 16, 20, 28, 999]);
    expect([...ladder].sort((a, b) => a - b)).toEqual(ladder);
  });

  it('names no size outside the ladder', () => {
    const ladder = new Set<number>([Radius.xs, Radius.sm, Radius.md, Radius.lg, Radius.xl, Radius.pill]);
    for (const [key, value] of Object.entries(Radius)) {
      expect(ladder.has(value), `${key} = ${value} is off the ladder`).toBe(true);
    }
  });
});

describe('HitTarget', () => {
  it('minimum hit target is at least 44 (Apple HIG)', () => {
    expect(HitTarget.min).toBeGreaterThanOrEqual(44);
  });

  it('tab bar hit target is at least 44', () => {
    expect(HitTarget.tabBar).toBeGreaterThanOrEqual(44);
  });

  it('android hit target is at least 48 (Material)', () => {
    expect(HitTarget.android).toBeGreaterThanOrEqual(48);
    expect(HitTarget.android).toBeGreaterThanOrEqual(HitTarget.min);
  });
});
