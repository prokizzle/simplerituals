import { describe, it, expect } from 'vitest';
import { PACKS } from '../data/packs';
import { getAvailableOnboardingPacks, isWindowUnlocked } from './windowAccess';

describe('isWindowUnlocked', () => {
  it('morning is always unlocked, regardless of pro', () => {
    expect(isWindowUnlocked('morning', false)).toBe(true);
    expect(isWindowUnlocked('morning', true)).toBe(true);
  });

  it('afternoon/evening are locked for free users', () => {
    expect(isWindowUnlocked('afternoon', false)).toBe(false);
    expect(isWindowUnlocked('evening', false)).toBe(false);
  });

  it('afternoon/evening unlock when pro', () => {
    expect(isWindowUnlocked('afternoon', true)).toBe(true);
    expect(isWindowUnlocked('evening', true)).toBe(true);
  });

  it('opens fully when RevenueCat is unconfigured (no dead end)', () => {
    expect(isWindowUnlocked('afternoon', false, false)).toBe(true);
    expect(isWindowUnlocked('evening', false, false)).toBe(true);
  });

  it('defaults rcConfigured to true (afternoon stays locked for free)', () => {
    expect(isWindowUnlocked('afternoon', false)).toBe(false);
  });
});

describe('getAvailableOnboardingPacks', () => {
  it('excludes packs in locked or disabled windows', () => {
    const packs = getAvailableOnboardingPacks(
      PACKS,
      new Set(['morning', 'afternoon', 'evening']),
      false,
      true,
    );
    expect(packs.map((pack) => pack.id)).toEqual(['slow']);
  });

  it('includes free packs from enabled windows for Pro', () => {
    const packs = getAvailableOnboardingPacks(
      PACKS,
      new Set(['afternoon', 'evening']),
      true,
      true,
    );
    expect(packs.map((pack) => pack.id)).toEqual(['deep', 'grief']);
  });
});
