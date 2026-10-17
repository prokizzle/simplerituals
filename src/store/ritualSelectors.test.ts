import { describe, it, expect } from 'vitest';
import {
  groupRitualsByTier,
  countDone,
  countTotal,
  findNext,
  findAfterNext,
  orderForFeed,
} from './ritualSelectors';
import type { Ritual } from '../data/rituals';

const r = (overrides: Partial<Ritual>): Ritual => ({
  id: 'x', n: 'Test', sub: '', t: '07:00', tier: 'must', done: false, ...overrides,
});

describe('groupRitualsByTier', () => {
  it('groups rituals by tier', () => {
    const list = [
      r({ id: 'a', tier: 'must' }),
      r({ id: 'b', tier: 'should' }),
      r({ id: 'c', tier: 'must' }),
    ];
    const grouped = groupRitualsByTier(list);
    expect(grouped.must).toHaveLength(2);
    expect(grouped.should).toHaveLength(1);
    expect(grouped.could).toBeUndefined();
  });

  it('returns empty object for empty list', () => {
    expect(groupRitualsByTier([])).toEqual({});
  });
});

describe('countDone', () => {
  it('counts done non-wont rituals', () => {
    const list = [
      r({ done: true, tier: 'must' }),
      r({ done: true, tier: 'wont' }),
      r({ done: false, tier: 'must' }),
    ];
    expect(countDone(list)).toBe(1);
  });

  it('returns 0 for empty list', () => {
    expect(countDone([])).toBe(0);
  });
});

describe('countTotal', () => {
  it('counts non-wont rituals regardless of done state', () => {
    const list = [
      r({ tier: 'must', done: true }),
      r({ tier: 'wont', done: false }),
      r({ tier: 'should', done: false }),
    ];
    expect(countTotal(list)).toBe(2);
  });
});

describe('findNext', () => {
  it('returns first undone non-wont ritual', () => {
    const list = [
      r({ id: 'a', tier: 'must', done: true }),
      r({ id: 'b', tier: 'should', done: false }),
      r({ id: 'c', tier: 'could', done: false }),
    ];
    expect(findNext(list)?.id).toBe('b');
  });

  it('skips wont rituals', () => {
    const list = [
      r({ id: 'a', tier: 'wont', done: false }),
      r({ id: 'b', tier: 'must', done: false }),
    ];
    expect(findNext(list)?.id).toBe('b');
  });

  it('returns undefined when all done', () => {
    const list = [r({ done: true })];
    expect(findNext(list)).toBeUndefined();
  });
});

describe('findAfterNext', () => {
  it('returns second undone non-wont ritual', () => {
    const list = [
      r({ id: 'a', tier: 'must', done: false }),
      r({ id: 'b', tier: 'must', done: false }),
      r({ id: 'c', tier: 'must', done: false }),
    ];
    expect(findAfterNext(list)?.id).toBe('b');
  });

  it('returns undefined when only one undone', () => {
    const list = [
      r({ id: 'a', done: true }),
      r({ id: 'b', done: false }),
    ];
    expect(findAfterNext(list)).toBeUndefined();
  });

  it('returns undefined when none undone', () => {
    expect(findAfterNext([r({ done: true })])).toBeUndefined();
  });
});

// SIM-238: next follows tier order (Must, Should, Could); inside a tier, list position.
describe('orderForFeed', () => {
  it('sorts by tier and keeps list position inside a tier', () => {
    const list = [
      r({ id: 's1', tier: 'should' }),
      r({ id: 'w', tier: 'wont' }),
      r({ id: 'm1', tier: 'must' }),
      r({ id: 'c', tier: 'could' }),
      r({ id: 's2', tier: 'should' }),
      r({ id: 'm2', tier: 'must' }),
    ];
    expect(orderForFeed(list).map((x) => x.id)).toEqual(['m1', 'm2', 's1', 's2', 'c', 'w']);
  });

  it('does not mutate the stored list', () => {
    const list = [r({ id: 's', tier: 'should' }), r({ id: 'm', tier: 'must' })];
    orderForFeed(list);
    expect(list.map((x) => x.id)).toEqual(['s', 'm']);
  });
});

describe('next follows tier order (SIM-238 reproduced cases)', () => {
  it('a Must added after a Should is next', () => {
    const list = [r({ id: 's', tier: 'should' }), r({ id: 'm-new', tier: 'must' })];
    expect(findNext(list)?.id).toBe('m-new');
    expect(findAfterNext(list)?.id).toBe('s');
  });

  it('a Could raised to Must overtakes an older Should', () => {
    const list = [r({ id: 's', tier: 'should' }), r({ id: 'raised', tier: 'must' })];
    expect(findNext(list)?.id).toBe('raised');
  });

  it('two postponed Musts still lead the stored order [Should, Could, Must, Must]', () => {
    const list = [
      r({ id: 's', tier: 'should' }),
      r({ id: 'c', tier: 'could' }),
      r({ id: 'm1', tier: 'must' }),
      r({ id: 'm2', tier: 'must' }),
    ];
    expect(findNext(list)?.id).toBe('m1');
    expect(findAfterNext(list)?.id).toBe('m2');
  });

  it("A Founder's Day afternoon starts with a Must, not \"Walk after lunch\"", () => {
    const list = [
      r({ id: 'walk', n: 'Walk after lunch', tier: 'should' }),
      r({ id: 'ship', n: 'Ship one small thing', tier: 'must' }),
      r({ id: 'close', n: 'Close the laptop', tier: 'must' }),
    ];
    expect(findNext(list)?.id).toBe('ship');
    expect(findAfterNext(list)?.id).toBe('close');
  });

  it('then crosses into the next tier when a tier has one open ritual', () => {
    const list = [
      r({ id: 'c', tier: 'could' }),
      r({ id: 'm', tier: 'must' }),
      r({ id: 's', tier: 'should', done: true }),
    ];
    expect(findNext(list)?.id).toBe('m');
    expect(findAfterNext(list)?.id).toBe('c');
  });
});
