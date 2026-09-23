import { describe, it, expect } from 'vitest';
import { windowSetToRecord } from './prefs';
import type { TimeOfDay } from '../data/rituals';

describe('windowSetToRecord', () => {
  it('maps a set of enabled windows to a full boolean record', () => {
    const set = new Set<TimeOfDay>(['morning', 'evening']);
    expect(windowSetToRecord(set)).toEqual({ morning: true, afternoon: false, evening: true });
  });

  it('is all false for an empty set', () => {
    expect(windowSetToRecord(new Set())).toEqual({ morning: false, afternoon: false, evening: false });
  });
});
