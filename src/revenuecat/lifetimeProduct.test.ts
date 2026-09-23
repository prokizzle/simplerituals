import { describe, expect, it, vi } from 'vitest';
import type { PRODUCT_CATEGORY } from 'react-native-purchases';
import {
  LIFETIME_PRODUCT_CATEGORY,
  LIFETIME_PRODUCT_ID,
  assertLifetimePackage,
  filterLifetimePackages,
} from './lifetimeProduct';

const pkg = (identifier: string, category: PRODUCT_CATEGORY) => ({
  identifier: '$rc_lifetime',
  product: { identifier, productCategory: category },
}) as never;

describe('lifetime RevenueCat product boundary', () => {
  it('keeps only the exact non-subscription lifetime product', () => {
    const valid = pkg(LIFETIME_PRODUCT_ID, LIFETIME_PRODUCT_CATEGORY);
    const subscription = pkg(LIFETIME_PRODUCT_ID, 'SUBSCRIPTION' as PRODUCT_CATEGORY);
    const wrongId = pkg('other.product', LIFETIME_PRODUCT_CATEGORY);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(filterLifetimePackages([subscription, valid, wrongId])).toEqual([valid]);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-allowlisted package at the purchase boundary', () => {
    expect(() => assertLifetimePackage(
      pkg(LIFETIME_PRODUCT_ID, 'SUBSCRIPTION' as PRODUCT_CATEGORY),
    )).toThrow('not the Simple Rituals lifetime product');
  });
});
