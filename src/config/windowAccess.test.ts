import { describe, it, expect } from 'vitest';
import { PACKS } from '../data/packs';
import {
  ACCESS_POLICY,
  FREE_FOR_ALL,
  FULL_DAY_PAID,
  getAvailableOnboardingPacks,
  isPackUnlocked,
  isProPack,
  isWindowUnlocked,
  sellsUpgrade,
} from './windowAccess';

const ALL_WINDOWS = new Set(['morning', 'afternoon', 'evening'] as const);

describe('the shipped policy (decision 036)', () => {
  it('is free for all', () => {
    expect(ACCESS_POLICY).toBe(FREE_FOR_ALL);
  });

  it('opens every part of the day without Pro, with RevenueCat configured', () => {
    for (const window of ['morning', 'afternoon', 'evening'] as const) {
      expect(isWindowUnlocked(window, false, true)).toBe(true);
      expect(isWindowUnlocked(window, false)).toBe(true);
    }
  });

  it('opens every pack, the ones marked free: false included', () => {
    expect(PACKS.some((pack) => !pack.free)).toBe(true);
    for (const pack of PACKS) {
      expect(isProPack(pack)).toBe(false);
      expect(isPackUnlocked(pack, false)).toBe(true);
    }
  });

  it('sells nothing, so Settings has no upgrade card or Restore', () => {
    expect(sellsUpgrade()).toBe(false);
  });

  it('offers onboarding every pack in every enabled window', () => {
    const packs = getAvailableOnboardingPacks(PACKS, ALL_WINDOWS, false, true);
    expect(packs.map((pack) => pack.id)).toEqual(PACKS.map((pack) => pack.id));
  });
});

describe('isWindowUnlocked under the dormant 1.0 policy', () => {
  it('morning is always unlocked, regardless of pro', () => {
    expect(isWindowUnlocked('morning', false, true, FULL_DAY_PAID)).toBe(true);
    expect(isWindowUnlocked('morning', true, true, FULL_DAY_PAID)).toBe(true);
  });

  it('afternoon/evening are locked for free users', () => {
    expect(isWindowUnlocked('afternoon', false, true, FULL_DAY_PAID)).toBe(false);
    expect(isWindowUnlocked('evening', false, true, FULL_DAY_PAID)).toBe(false);
  });

  it('afternoon/evening unlock when pro', () => {
    expect(isWindowUnlocked('afternoon', true, true, FULL_DAY_PAID)).toBe(true);
    expect(isWindowUnlocked('evening', true, true, FULL_DAY_PAID)).toBe(true);
  });

  it('opens fully when RevenueCat is unconfigured (no dead end)', () => {
    expect(isWindowUnlocked('afternoon', false, false, FULL_DAY_PAID)).toBe(true);
    expect(isWindowUnlocked('evening', false, false, FULL_DAY_PAID)).toBe(true);
  });

  it('defaults rcConfigured to true (afternoon stays locked for free)', () => {
    expect(isWindowUnlocked('afternoon', false, undefined, FULL_DAY_PAID)).toBe(false);
  });
});

describe('packs under the dormant 1.0 policy', () => {
  it('sells the packs marked free: false, which Pro opens', () => {
    const wind = PACKS.find((pack) => pack.id === 'wind')!;
    const slow = PACKS.find((pack) => pack.id === 'slow')!;
    expect(isProPack(wind, FULL_DAY_PAID)).toBe(true);
    expect(isPackUnlocked(wind, false, FULL_DAY_PAID)).toBe(false);
    expect(isPackUnlocked(wind, true, FULL_DAY_PAID)).toBe(true);
    expect(isProPack(slow, FULL_DAY_PAID)).toBe(false);
    expect(isPackUnlocked(slow, false, FULL_DAY_PAID)).toBe(true);
  });

  it('sells an upgrade', () => {
    expect(sellsUpgrade(FULL_DAY_PAID)).toBe(true);
  });

  it('excludes packs in locked or disabled windows from onboarding', () => {
    const packs = getAvailableOnboardingPacks(PACKS, ALL_WINDOWS, false, true, FULL_DAY_PAID);
    expect(packs.map((pack) => pack.id)).toEqual(['slow']);
  });

  it('offers Pro only the free packs from enabled windows in onboarding', () => {
    const packs = getAvailableOnboardingPacks(
      PACKS,
      new Set(['afternoon', 'evening']),
      true,
      true,
      FULL_DAY_PAID,
    );
    expect(packs.map((pack) => pack.id)).toEqual(['deep', 'grief']);
  });
});
