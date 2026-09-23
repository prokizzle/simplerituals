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
});

describe('HitTarget', () => {
  it('minimum hit target is at least 44 (Apple HIG)', () => {
    expect(HitTarget.min).toBeGreaterThanOrEqual(44);
  });

  it('tab bar hit target is at least 44', () => {
    expect(HitTarget.tabBar).toBeGreaterThanOrEqual(44);
  });
});
