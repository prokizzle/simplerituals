import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    });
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
