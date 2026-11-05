import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  failWrite: false,
  track: vi.fn(),
  today: '2026-11-04',
  state: {} as Record<string, unknown>,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => h.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      if (h.failWrite) throw new Error('disk full');
      h.storage.set(key, value);
    }),
  },
}));
vi.mock('./analytics', () => ({ track: h.track }));
vi.mock('../utils/ritualUtils', () => ({ getTodayId: () => h.today }));
vi.mock('../store/ritualStore', () => ({
  // Selector reads come from the same fake state; a test rerenders after changing it.
  useRitualStore: Object.assign((select: (state: Record<string, unknown>) => unknown) => select(h.state), {
    getState: () => h.state,
  }),
}));

import {
  FIRST_SEEN_DAY_KEY,
  SNAPSHOT_DAY_KEY,
  noteFirstSeen,
  refreshThenSnapshot,
  sendDailySnapshotIfDue,
  useDailySnapshotTelemetry,
} from './useDailySnapshotTelemetry';

const loaded = {
  uid: 'anon',
  isLoading: false,
  addsInFlight: 0,
  rituals: {
    morning: [{ id: 'a', n: 'Call my sister', sub: '', t: '', tier: 'must', done: false }],
    afternoon: [],
    evening: [{ id: 'b', n: 'Stretch', sub: '', t: '', tier: 'wont', done: false }],
  },
  completions: { '2026-10-01': 'kept' },
};

describe('daily_snapshot (goodparts-1fnw)', () => {
  beforeEach(() => {
    h.storage.clear();
    h.failWrite = false;
    h.track.mockClear();
    h.today = '2026-11-04';
    h.state = { ...loaded };
  });

  it('sends counts and an age bucket once a day, never a name', async () => {
    await sendDailySnapshotIfDue();
    await sendDailySnapshotIfDue();
    expect(h.track).toHaveBeenCalledOnce();
    const [event, properties] = h.track.mock.calls[0];
    expect(event).toBe('daily_snapshot');
    expect(properties).toMatchObject({ morning_must: 1, evening_wont: 1, afternoon_must: 0, days_since_install: '30-89' });
    expect(JSON.stringify(properties)).not.toContain('Call my sister');
    expect(h.storage.get(SNAPSHOT_DAY_KEY)).toBe('2026-11-04');
    // Dated from the 2026-10-01 completion, the earlier of the two.
    expect(h.storage.get(FIRST_SEEN_DAY_KEY)).toBe('2026-10-01');

    h.today = '2026-11-05';
    await sendDailySnapshotIfDue();
    expect(h.track).toHaveBeenCalledTimes(2);
  });

  it('dates a new install from its first open', async () => {
    h.state = { ...loaded, completions: {} };
    await sendDailySnapshotIfDue();
    expect(h.track.mock.calls[0][1]).toMatchObject({ days_since_install: '0' });
  });

  it('dates an install from its first open even when the snapshot waits (Copilot on #1390)', async () => {
    h.state = { ...loaded, isLoading: true, completions: {} };
    h.today = '2026-11-01';
    await noteFirstSeen();
    await sendDailySnapshotIfDue();
    expect(h.track).not.toHaveBeenCalled();
    h.today = '2026-11-05';
    await noteFirstSeen();
    h.state = { ...loaded, completions: {} };
    await sendDailySnapshotIfDue();
    expect(h.storage.get(FIRST_SEEN_DAY_KEY)).toBe('2026-11-01');
    expect(h.track.mock.calls[0][1]).toMatchObject({ days_since_install: '1-6' });
  });

  it('sends nothing after a failed read, so the retry that succeeds sends the day (Copilot on #1390)', async () => {
    h.state = { ...loaded, error: 'Error: offline', rituals: { morning: [], afternoon: [], evening: [] } };
    await sendDailySnapshotIfDue();
    expect(h.track).not.toHaveBeenCalled();
    expect(h.storage.has(SNAPSHOT_DAY_KEY)).toBe(false);
    h.state = { ...loaded, error: null };
    await sendDailySnapshotIfDue();
    expect(h.track.mock.calls[0][1]).toMatchObject({ morning_must: 1 });
  });

  it('keeps the install age after an account reset removes the completion record (Copilot on #1390)', async () => {
    await sendDailySnapshotIfDue();
    expect(h.track.mock.calls[0][1]).toMatchObject({ days_since_install: '30-89' });
    expect(h.storage.get(FIRST_SEEN_DAY_KEY)).toBe('2026-10-01');
    h.today = '2026-11-05';
    h.state = { ...loaded, completions: {} };
    await sendDailySnapshotIfDue();
    expect(h.track.mock.calls[1][1]).toMatchObject({ days_since_install: '30-89' });
  });

  it('waits for the library to load', async () => {
    h.state = { ...loaded, isLoading: true };
    await sendDailySnapshotIfDue();
    h.state = { ...loaded, uid: null };
    await sendDailySnapshotIfDue();
    expect(h.track).not.toHaveBeenCalled();
    expect(h.storage.size).toBe(0);
  });

  it('sends nothing while the library is empty, as an offline cold start reads it (Copilot on #1390)', async () => {
    h.state = { ...loaded, completions: {}, rituals: { morning: [], afternoon: [], evening: [] } };
    await sendDailySnapshotIfDue();
    expect(h.track).not.toHaveBeenCalled();
    expect(h.storage.has(SNAPSHOT_DAY_KEY)).toBe(false);
    h.state = { ...loaded };
    await sendDailySnapshotIfDue();
    expect(h.track.mock.calls[0][1]).toMatchObject({ morning_must: 1, days_since_install: '30-89' });
  });

  it('waits while a shown ritual is still saving, so a rolled-back add is never counted (Sentry and Copilot on #1390)', async () => {
    h.state = { ...loaded, addsInFlight: 1 };
    await sendDailySnapshotIfDue();
    expect(h.track).not.toHaveBeenCalled();
    expect(h.storage.has(SNAPSHOT_DAY_KEY)).toBe(false);
    h.state = { ...loaded, addsInFlight: 0 };
    await sendDailySnapshotIfDue();
    expect(h.track).toHaveBeenCalledOnce();
  });

  it('sends nothing when the day cannot be stamped, so it never repeats', async () => {
    h.failWrite = true;
    await expect(sendDailySnapshotIfDue()).resolves.toBeUndefined();
    expect(h.track).not.toHaveBeenCalled();
  });

  describe('mounted at the app shell (Copilot on #1390)', () => {
    it('stamps first sight while the library is still loading, and sends nothing yet', async () => {
      h.state = { ...loaded, isLoading: true };
      renderHook(() => useDailySnapshotTelemetry());
      await waitFor(() => expect(h.storage.get(FIRST_SEEN_DAY_KEY)).toBe('2026-11-04'));
      expect(h.track).not.toHaveBeenCalled();
    });

    it('sends the snapshot once the library finishes loading', async () => {
      h.state = { ...loaded, isLoading: true };
      const { rerender } = renderHook(() => useDailySnapshotTelemetry());
      h.state = { ...loaded };
      rerender();
      await waitFor(() => expect(h.track).toHaveBeenCalledOnce());
      expect(h.track.mock.calls[0][0]).toBe('daily_snapshot');
    });

    it('sends once onboarding has saved the first ritual to an empty library', async () => {
      h.state = { ...loaded, completions: {}, rituals: { morning: [], afternoon: [], evening: [] } };
      const { rerender } = renderHook(() => useDailySnapshotTelemetry());
      await waitFor(() => expect(h.storage.get(FIRST_SEEN_DAY_KEY)).toBe('2026-11-04'));
      expect(h.track).not.toHaveBeenCalled();
      // Shown before its save settles: still waiting.
      h.state = { ...loaded, completions: {}, addsInFlight: 1 };
      rerender();
      await act(async () => {});
      expect(h.track).not.toHaveBeenCalled();
      h.state = { ...loaded, completions: {}, addsInFlight: 0 };
      rerender();
      await waitFor(() => expect(h.track).toHaveBeenCalledOnce());
      expect(h.track.mock.calls[0][1]).toMatchObject({ morning_must: 1, days_since_install: '0' });
    });

    it('leaves the foreground to App, so it adds no listener of its own', () => {
      const { unmount } = renderHook(() => useDailySnapshotTelemetry());
      unmount();
      expect(h.track).toHaveBeenCalledTimes(0);
    });
  });

  describe('on a return to the foreground (Copilot on #1390)', () => {
    it('counts the library the refresh reloaded, not the one held before it', async () => {
      h.today = '2026-11-05';
      h.storage.set(SNAPSHOT_DAY_KEY, '2026-11-04');
      await refreshThenSnapshot(async () => {
        // Another device moved the morning ritual to the evening while this app was away.
        h.state = {
          ...loaded,
          rituals: {
            morning: [],
            afternoon: [],
            evening: [
              { id: 'a', n: 'Call my sister', sub: '', t: '', tier: 'must', done: false },
              { id: 'b', n: 'Stretch', sub: '', t: '', tier: 'wont', done: false },
            ],
          },
        };
      });
      expect(h.track).toHaveBeenCalledOnce();
      expect(h.track.mock.calls[0][1]).toMatchObject({ morning_must: 0, evening_must: 1, evening_wont: 1 });
    });

    it('sends nothing more on a same-day return', async () => {
      await sendDailySnapshotIfDue();
      await refreshThenSnapshot(async () => {});
      expect(h.track).toHaveBeenCalledOnce();
    });
  });
});
