import { Ritual, Tier } from '../data/rituals';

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

export function findNext(rituals: Ritual[]): Ritual | undefined {
  return rituals.find((r) => !r.done && r.tier !== 'wont');
}

export function findAfterNext(rituals: Ritual[]): Ritual | undefined {
  const next = findNext(rituals);
  if (!next) return undefined;
  return rituals.find((r) => !r.done && r.tier !== 'wont' && r.id !== next.id);
}
