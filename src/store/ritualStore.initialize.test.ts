import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { ensureAuth, loadCompletions, loadRituals } = vi.hoisted(() => ({
  ensureAuth: vi.fn(),
  loadCompletions: vi.fn(),
  loadRituals: vi.fn(),
}));
vi.mock('../backend/auth', () => ({ ensureAuth }));
vi.mock('../backend/reads', () => ({ loadCompletions, loadRituals }));
vi.mock('../backend/writes', () => ({
  writeCompletion: vi.fn(),
  writeRitual: vi.fn(),
  writeRitualOrder: vi.fn(),
  writeRitualPositions: vi.fn(async () => {}),
  deleteRitual: vi.fn(),
}));
vi.mock('../backend/switchPack', () => ({ switchToPack: vi.fn() }));

import { useRitualStore } from './ritualStore';

const emptyToday = { morning: [], afternoon: [], evening: [] };
const emptyRituals = { morning: [], afternoon: [], evening: [] };

describe('ritual store startup recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ensureAuth.mockResolvedValue('u1');
    loadCompletions.mockResolvedValue({ byDate: {}, today: emptyToday });
    loadRituals.mockResolvedValue({ rituals: emptyRituals, activePackId: 'slow' });
    useRitualStore.setState({
      uid: null,
      isAuthenticated: false,
      isLoading: true,
      error: null,
      rituals: emptyRituals,
      todayCompleted: emptyToday,
      completions: {},
      completionOps: [],
      completionSyncError: null,
    });
  });

  it('clears the retry banner for a tap another account failed to save (SIM-238)', async () => {
    useRitualStore.setState({
      completionSyncError: 'morning',
      completionOps: [{
        uid: 'anon-uid', dayId: '2026-10-16', window: 'morning', ritualId: 'a', kind: 'add',
        seq: 1, status: 'failed', settledAt: 2,
      }],
    });

    await useRitualStore.getState().initialize();

    expect(useRitualStore.getState()).toMatchObject({ uid: 'u1', completionSyncError: null, completionOps: [] });
  });

  it('keeps the retry banner for this account\'s own failed tap', async () => {
    useRitualStore.setState({
      completionSyncError: 'evening',
      completionOps: [{
        uid: 'u1', dayId: '2026-10-16', window: 'evening', ritualId: 'a', kind: 'add',
        seq: 1, status: 'failed', settledAt: 2,
      }],
    });

    await useRitualStore.getState().initialize();

    expect(useRitualStore.getState().completionSyncError).toBe('evening');
    expect(useRitualStore.getState().completionOps).toHaveLength(1);
  });

  it('recovers from an authentication failure when initialize is retried', async () => {
    ensureAuth.mockRejectedValueOnce(new Error('auth offline'));
    await useRitualStore.getState().initialize();
    expect(useRitualStore.getState()).toMatchObject({
      isLoading: false,
      error: 'Error: auth offline',
    });

    await useRitualStore.getState().initialize();
    expect(useRitualStore.getState()).toMatchObject({
      uid: 'u1',
      isLoading: false,
      error: null,
    });
  });

  it('stops on a completion read failure and retries all reads', async () => {
    loadCompletions.mockRejectedValueOnce(new Error('Firestore offline'));
    await useRitualStore.getState().initialize();
    expect(useRitualStore.getState().error).toBe('Error: Firestore offline');
    expect(loadRituals).not.toHaveBeenCalled();

    await useRitualStore.getState().initialize();
    expect(loadCompletions).toHaveBeenCalledTimes(2);
    expect(loadRituals).toHaveBeenCalledOnce();
    expect(useRitualStore.getState().error).toBeNull();
  });
});

describe('Today opens on the clock\'s window (SIM-238)', () => {
  afterEach(() => vi.useRealTimers());

  it('initialize selects the window matching local time, even a locked one', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 16, 20, 15));
    ensureAuth.mockResolvedValue('u1');
    loadCompletions.mockResolvedValue({ byDate: {}, today: emptyToday });
    loadRituals.mockResolvedValue({ rituals: emptyRituals, activePackId: 'slow' });
    useRitualStore.setState({ timeSegment: 'morning' });

    await useRitualStore.getState().initialize();

    expect(useRitualStore.getState().timeSegment).toBe('evening');
  });
});
