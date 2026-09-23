import { describe, it, expect } from 'vitest';
import {
  groupRitualsByTier,
  countDone,
  countTotal,
  findNext,
  findAfterNext,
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
