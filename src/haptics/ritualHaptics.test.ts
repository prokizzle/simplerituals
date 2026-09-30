import { beforeEach, describe, expect, it, vi } from 'vitest';

const haptics = vi.hoisted(() => ({
  selectionAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
}));
vi.mock('expo-haptics', () => ({
  ...haptics,
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

import type { Ritual } from '../data/rituals';
import { isAllClear, playToggleHaptic } from './ritualHaptics';

const ritual = (id: string, done: boolean, tier: Ritual['tier'] = 'must'): Ritual => ({
  id, n: id, sub: '', t: '07:00', tier, done,
});

describe('isAllClear', () => {
  it('is true when every non-parked ritual is done', () => {
    expect(isAllClear([ritual('a', true), ritual('b', false, 'wont')])).toBe(true);
  });

  it('is false while a non-parked ritual is open', () => {
    expect(isAllClear([ritual('a', true), ritual('b', false, 'could')])).toBe(false);
  });

  it('is false for a window with nothing to do', () => {
    expect(isAllClear([])).toBe(false);
    expect(isAllClear([ritual('a', false, 'wont')])).toBe(false);
  });
});

describe('playToggleHaptic', () => {
  beforeEach(() => vi.clearAllMocks());

  it('plays one selection haptic for a check that leaves the window open', () => {
    playToggleHaptic([ritual('a', false), ritual('b', false)], [ritual('a', true), ritual('b', false)]);

    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('plays one selection haptic for an uncheck', () => {
    playToggleHaptic([ritual('a', true)], [ritual('a', false)]);

    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('plays only the success haptic on the tap that clears the window', () => {
    playToggleHaptic([ritual('a', true), ritual('b', false)], [ritual('a', true), ritual('b', true)]);

    expect(haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('does not celebrate a window that was already clear', () => {
    const clear = [ritual('a', true), ritual('p', false, 'wont')];
    const toggledParked = [ritual('a', true), ritual('p', true, 'wont')];

    playToggleHaptic(clear, toggledParked);

    expect(haptics.notificationAsync).not.toHaveBeenCalled();
    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('never throws when the haptic engine rejects', async () => {
    haptics.selectionAsync.mockRejectedValueOnce(new Error('no engine'));

    expect(() => playToggleHaptic([ritual('a', false)], [ritual('a', false)])).not.toThrow();
    await Promise.resolve();
  });
});
