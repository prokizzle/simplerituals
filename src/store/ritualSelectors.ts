import { Ritual, TIER_ORDER, Tier } from '../data/rituals';

export function groupRitualsByTier(rituals: Ritual[]): Partial<Record<Tier, Ritual[]>> {
  const grouped: Partial<Record<Tier, Ritual[]>> = {};
  rituals.forEach((r) => {
    if (!grouped[r.tier]) grouped[r.tier] = [];
    grouped[r.tier]!.push(r);
  });
  return grouped;
}

export function countDone(rituals: Ritual[]): number {
  return rituals.filter((r) => r.done && r.tier !== 'wont').length;
}

export function countTotal(rituals: Ritual[]): number {
  return rituals.filter((r) => r.tier !== 'wont').length;
}

/**
 * The one order Today uses (SIM-238): Must, Should, Could, then Won't; inside a tier, list
 * position. `next`, `afterNext`, the grouped list and welcome-back all read it.
 */
export function orderForFeed(rituals: Ritual[]): Ritual[] {
  // Array.prototype.sort is stable, so equal tiers keep their stored order.
  return [...rituals].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
}

const isOpen = (r: Ritual) => !r.done && r.tier !== 'wont';

export function findNext(rituals: Ritual[]): Ritual | undefined {
  return orderForFeed(rituals).find(isOpen);
}

export function findAfterNext(rituals: Ritual[]): Ritual | undefined {
  return orderForFeed(rituals).filter(isOpen)[1];
}
