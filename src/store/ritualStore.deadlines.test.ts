import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ritual } from '../data/rituals';

const m = vi.hoisted(() => ({
  applyCompletionChange: vi.fn(),
  writeRitual: vi.fn(),
  writeRitualOrder: vi.fn(),
  writeRitualPositions: vi.fn(async () => {}),
  deleteRitual: vi.fn(),
  switchPack: vi.fn(),
  refreshPendingMigrationSource: vi.fn(),
  reportHandledError: vi.fn(),
  track: vi.fn(),
}));

vi.mock('../backend/writes', () => ({
  applyCompletionChange: m.applyCompletionChange,
  writeRitualPositions: m.writeRitualPositions,
  writeRitual: m.writeRitual,
  writeRitualOrder: m.writeRitualOrder,
  deleteRitual: m.deleteRitual,
}));
vi.mock('../backend/switchPack', () => ({
  switchToPack: m.switchPack,
}));
vi.mock('../firebase/accountMigrationFlow', () => ({
  refreshPendingMigrationSource: m.refreshPendingMigrationSource,
}));
vi.mock('../utils/reportHandledError', () => ({
  reportHandledError: m.reportHandledError,
}));
vi.mock('../analytics/analytics', () => ({ track: m.track }));

import { recordCompletionChange } from './completionOps';
import { syncRitual, switchToPack } from './ritualStore.deadlines';
import { WRITE_TIMEOUT_MS } from './writeTimeout';

const RITUAL: Ritual = {
  id: 'ritual-1',
  n: 'Stretch',
  sub: 'Two minutes',
  t: '06:30',
  tier: 'must',
  done: false,
};

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset().mockResolvedValue(undefined));
});

describe('source-side writes with a retained migration journal', () => {
  it('refreshes the retained journal after a ritual write lands', async () => {
    const get = () => ({
      uid: 'anon-uid',
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
      timeSegment: 'morning' as const,
    });

    await expect(syncRitual(RITUAL, 'morning', undefined, get as never)).resolves.toBe(true);

    expect(m.writeRitual).toHaveBeenCalledWith(RITUAL, 'morning', 0, 'anon-uid');
    expect(m.refreshPendingMigrationSource).toHaveBeenCalledWith('anon-uid');
    expect(m.writeRitual.mock.invocationCallOrder[0])
      .toBeLessThan(m.refreshPendingMigrationSource.mock.invocationCallOrder[0]);
  });

  it('keeps a committed ritual write successful when journal refresh fails', async () => {
    m.refreshPendingMigrationSource.mockRejectedValueOnce(new Error('storage offline')).mockResolvedValueOnce(undefined);
    const get = () => ({
      uid: 'anon-uid',
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
      timeSegment: 'morning' as const,
    });

    await expect(syncRitual(RITUAL, 'morning', undefined, get as never)).resolves.toBe(true);

    expect(m.refreshPendingMigrationSource).toHaveBeenCalledTimes(2);
    expect(m.reportHandledError).toHaveBeenCalledWith(
      'Pending migration journal refresh failed',
      expect.any(Error),
      expect.objectContaining({ uid: 'anon-uid', source: 'sync-ritual', ritualId: 'ritual-1', timeSegment: 'morning' }),
    );
  });

  it('refreshes the retained journal after a completion write lands', async () => {
    const set = vi.fn();
    const get = () => ({
      uid: 'anon-uid',
      rituals: { morning: [{ ...RITUAL, done: true }], afternoon: [], evening: [] },
      completions: {},
      todayCompleted: { morning: [], afternoon: [], evening: [] },
      completionOps: [],
      completionsDay: null,
      completionSyncError: null,
      rolloverIfNewDay: vi.fn(),
    });

    await expect(recordCompletionChange('morning', RITUAL.id, 'add', get as never, set)).resolves.toBe(true);

    expect(m.applyCompletionChange).toHaveBeenCalledOnce();
    expect(m.refreshPendingMigrationSource).toHaveBeenCalledWith('anon-uid');
    expect(m.applyCompletionChange.mock.invocationCallOrder[0])
      .toBeLessThan(m.refreshPendingMigrationSource.mock.invocationCallOrder[0]);
  });

  it('refreshes the retained journal after a pack switch lands', async () => {
    const set = vi.fn();
    const result = {
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
      activePackId: 'starter',
    };
    m.switchPack.mockResolvedValue(result);
    const get = () => ({
      uid: 'anon-uid',
      isSwitching: false,
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
    });

    await expect(switchToPack({ id: 'starter' } as never, get as never, set)).resolves.toBe(true);

    expect(m.switchPack).toHaveBeenCalledWith(
      { id: 'starter' },
      'anon-uid',
      { morning: [RITUAL], afternoon: [], evening: [] },
    );
    expect(set).toHaveBeenCalledWith(result);
    // The pack id is ours; nothing about the set it replaced is sent (goodparts-1fnw).
    expect(m.track.mock.calls).toEqual([['pack_adopted', { pack_id: 'starter' }]]);
    expect(m.refreshPendingMigrationSource).toHaveBeenCalledWith('anon-uid');
    expect(m.switchPack.mock.invocationCallOrder[0])
      .toBeLessThan(m.refreshPendingMigrationSource.mock.invocationCallOrder[0]);
  });

  it('reports a pack switch that gave up and then applied late (Sentry on #1390)', async () => {
    vi.useFakeTimers();
    try {
      const set = vi.fn();
      const result = { rituals: { morning: [RITUAL], afternoon: [], evening: [] }, activePackId: 'starter' };
      let commit: (value: typeof result) => void = () => {};
      m.switchPack.mockImplementation(() => new Promise((resolve) => { commit = resolve; }));
      const get = () => ({ uid: 'anon-uid', isSwitching: false, rituals: { morning: [], afternoon: [], evening: [] } });

      const switching = switchToPack({ id: 'starter' } as never, get as never, set);
      await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
      await expect(switching).resolves.toBe(false);
      expect(m.track).not.toHaveBeenCalled();

      commit(result);
      await vi.advanceTimersByTimeAsync(1);
      expect(set).toHaveBeenCalledWith(result);
      expect(m.track.mock.calls).toEqual([['pack_adopted', { pack_id: 'starter' }]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a committed pack switch successful when journal refresh fails', async () => {
    const set = vi.fn();
    const result = {
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
      activePackId: 'starter',
    };
    m.switchPack.mockResolvedValue(result);
    m.refreshPendingMigrationSource.mockRejectedValueOnce(new Error('storage offline')).mockResolvedValueOnce(undefined);
    const get = () => ({
      uid: 'anon-uid',
      isSwitching: false,
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
    });

    await expect(switchToPack({ id: 'starter' } as never, get as never, set)).resolves.toBe(true);

    expect(set).toHaveBeenCalledWith(result);
    expect(m.refreshPendingMigrationSource).toHaveBeenCalledTimes(2);
    expect(m.reportHandledError).toHaveBeenCalledWith(
      'Pending migration journal refresh failed',
      expect.any(Error),
      expect.objectContaining({ uid: 'anon-uid', source: 'switch-pack', packId: 'starter' }),
    );
  });
});

describe('pack adoption usage event (goodparts-1fnw)', () => {
  it('reports nothing for a pack switch that failed', async () => {
    m.switchPack.mockRejectedValue(new Error('offline'));
    const get = () => ({
      uid: 'anon-uid',
      isSwitching: false,
      rituals: { morning: [RITUAL], afternoon: [], evening: [] },
    });
    await expect(switchToPack({ id: 'wind' } as never, get as never, vi.fn())).resolves.toBe(false);
    expect(m.track).not.toHaveBeenCalled();
  });
});
