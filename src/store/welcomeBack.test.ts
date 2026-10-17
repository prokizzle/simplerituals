import { describe, expect, it } from 'vitest';
import type { Ritual } from '../data/rituals';
import { findNext } from './ritualSelectors';
import { isWelcomeBack, pickWelcomeFocus, WELCOME_BACK_GAP_DAYS } from './welcomeBack';

const TODAY = '2026-10-08';

describe('isWelcomeBack', () => {
  it('turns on when the last kept day is the gap or more before today', () => {
    expect(WELCOME_BACK_GAP_DAYS).toBe(3);
    expect(isWelcomeBack({ '2026-10-05': 'kept' }, TODAY)).toBe(true);
    expect(isWelcomeBack({ '2026-09-01': 'kept' }, TODAY)).toBe(true);
  });

  it('stays off inside the gap', () => {
    expect(isWelcomeBack({ '2026-10-06': 'kept' }, TODAY)).toBe(false);
    expect(isWelcomeBack({ '2026-10-07': 'kept' }, TODAY)).toBe(false);
  });

  it('uses the latest kept day, not the earliest', () => {
    expect(isWelcomeBack({ '2026-09-01': 'kept', '2026-10-07': 'kept' }, TODAY)).toBe(false);
  });

  it('turns off once today is kept', () => {
    expect(isWelcomeBack({ '2026-09-01': 'kept', [TODAY]: 'kept' }, TODAY)).toBe(false);
  });

  it('never greets someone with no kept history', () => {
    expect(isWelcomeBack({}, TODAY)).toBe(false);
    expect(isWelcomeBack({ '2026-09-01': 'missed' }, TODAY)).toBe(false);
  });

  it('counts calendar days across a month boundary and a DST change', () => {
    expect(isWelcomeBack({ '2026-10-29': 'kept' }, '2026-11-01')).toBe(true);
    expect(isWelcomeBack({ '2026-10-30': 'kept' }, '2026-11-01')).toBe(false);
  });

  it('ignores records dated after today', () => {
    expect(isWelcomeBack({ '2026-10-01': 'kept', '2026-10-09': 'kept' }, TODAY)).toBe(true);
  });
});

const ritual = (id: string, tier: Ritual['tier'], done = false): Ritual => ({
  id, n: id, sub: '', t: '07:00', tier, done,
});

describe('pickWelcomeFocus', () => {
  it('prefers the first unchecked Must over earlier rituals of other tiers', () => {
    const list = [ritual('s', 'should'), ritual('m1', 'must', true), ritual('m2', 'must')];
    expect(pickWelcomeFocus(list)?.id).toBe('m2');
  });

  it('falls back to the normal next ritual when no Must is open', () => {
    const list = [ritual('p', 'wont'), ritual('m', 'must', true), ritual('c', 'could')];
    expect(pickWelcomeFocus(list)?.id).toBe('c');
  });

  it('returns nothing when the window has nothing open', () => {
    expect(pickWelcomeFocus([])).toBeUndefined();
    expect(pickWelcomeFocus([ritual('p', 'wont'), ritual('m', 'must', true)])).toBeUndefined();
  });

  it('agrees with the hero\'s next ritual (SIM-238)', () => {
    const lists = [
      [ritual('s', 'should'), ritual('m', 'must')],
      [ritual('c', 'could'), ritual('s', 'should'), ritual('m', 'must', true)],
      [ritual('w', 'wont'), ritual('c', 'could')],
    ];
    for (const list of lists) expect(pickWelcomeFocus(list)).toBe(findNext(list));
  });
});
