import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDoc, setDoc } from 'firebase/firestore';
import { PACKS, PACK_RITUALS } from '../data/packs';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { executeSwitchToPack } from './packOperations';
import { WRITE_TIMEOUT_MS } from './writeTimeout';

// `doc` returns a stand-in path so a test can name exactly which document a
// write or a delete touched.
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
}));
vi.mock('../firebase/config', () => ({ db: {} }));

const pack = PACKS[0];
const packSize = PACK_RITUALS[pack.id].length;

const ritualPath = (call: unknown[]) => (call[0] as { path: string }).path;
const deletedPaths = () => vi.mocked(deleteDoc).mock.calls.map((call) => ritualPath(call));
const profileCall = () =>
  vi.mocked(setDoc).mock.calls.find((call) => ritualPath(call).includes('/profile/'));

const currentRituals = (): Record<TimeOfDay, Ritual[]> => ({
  morning: [{ id: 'old-1', n: 'Old', sub: '', t: '07:00', tier: 'must', done: false }],
  afternoon: [],
  evening: [],
});

describe('executeSwitchToPack', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(setDoc).mockReset().mockResolvedValue(undefined);
    vi.mocked(deleteDoc).mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes every pack ritual, records the pack, then deletes the old rituals', async () => {
    const result = await executeSwitchToPack(pack, 'u1', currentRituals());

    expect(result.activePackId).toBe(pack.id);
    expect(profileCall()?.[1]).toEqual({ activePackId: pack.id });
    expect(deletedPaths()).toEqual(['users/u1/rituals/old-1']);
  });

  it('rejects for a pack with no rituals', async () => {
    await expect(executeSwitchToPack({ ...pack, id: 'nonexistent' }, 'u1', currentRituals()))
      .rejects.toThrow('No rituals for pack nonexistent');
    expect(setDoc).not.toHaveBeenCalled();
  });

  // The earlier rituals had already been written. Leaving them next to the
  // untouched old pack is what showed the user a mixed, duplicated list.
  it('removes the rituals it already wrote when a later ritual write fails', async () => {
    vi.mocked(setDoc)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('permission-denied'));

    await expect(executeSwitchToPack(pack, 'u1', currentRituals()))
      .rejects.toThrow('permission-denied');
    await vi.advanceTimersByTimeAsync(0);

    // Both issued refs, and nothing from the old pack.
    expect(deletedPaths()).toHaveLength(2);
    expect(deletedPaths().some((path) => path.endsWith('old-1'))).toBe(false);
  });

  it('waits for a timed-out ritual write to settle before undoing it', async () => {
    let commit!: () => void;
    vi.mocked(setDoc).mockImplementationOnce(
      () => new Promise<void>((resolve) => { commit = resolve; }),
    );

    const switching = executeSwitchToPack(pack, 'u1', currentRituals());
    const rejected = expect(switching).rejects.toThrow('Backend write timed out');
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await rejected;

    // Nothing is deleted while the write that may still commit is in flight.
    expect(deleteDoc).not.toHaveBeenCalled();
    commit();
    await vi.advanceTimersByTimeAsync(0);
    expect(deletedPaths()).toHaveLength(1);
  });

  // The profile write is what names the active pack. Swallowing its failure
  // deleted the old rituals and reported a switch that had not happened.
  it('undoes the new rituals and rejects when the profile write fails', async () => {
    vi.mocked(setDoc).mockImplementation((ref) =>
      (ref as unknown as { path: string }).path.includes('/profile/')
        ? Promise.reject(new Error('profile-denied'))
        : Promise.resolve(),
    );

    await expect(executeSwitchToPack(pack, 'u1', currentRituals()))
      .rejects.toThrow('profile-denied');
    await vi.advanceTimersByTimeAsync(0);

    expect(deletedPaths()).toHaveLength(packSize);
    expect(deletedPaths().some((path) => path.endsWith('old-1'))).toBe(false);
  });

  // fetchRituals reads every ritual document under the user, so a dropped delete
  // shows up beside the new pack on the next load. Reporting success there left
  // the user with a mixed list and no sign anything had gone wrong.
  it('rejects when an old-ritual delete fails instead of reporting a successful switch', async () => {
    vi.mocked(deleteDoc).mockRejectedValue(new Error('delete-denied'));

    await expect(executeSwitchToPack(pack, 'u1', currentRituals()))
      .rejects.toThrow('delete-denied');

    // The new pack and the profile are already durable; the cleanup is what
    // failed, so nothing rolls the new rituals back.
    expect(profileCall()?.[1]).toEqual({ activePackId: pack.id });
  });

  // One rejection must not cancel the rest: every stale document still gets its
  // delete issued, or a single failure would grow the leftover set.
  it('issues every old-ritual delete even when one of them fails', async () => {
    const stale: Record<TimeOfDay, Ritual[]> = {
      morning: [{ id: 'old-1', n: 'Old', sub: '', t: '07:00', tier: 'must', done: false }],
      afternoon: [{ id: 'old-2', n: 'Old2', sub: '', t: '13:00', tier: 'should', done: false }],
      evening: [],
    };
    vi.mocked(deleteDoc).mockImplementation((ref) =>
      (ref as unknown as { path: string }).path.endsWith('old-1')
        ? Promise.reject(new Error('delete-denied'))
        : Promise.resolve(),
    );

    await expect(executeSwitchToPack(pack, 'u1', stale)).rejects.toThrow('delete-denied');
    expect(deletedPaths()).toEqual(['users/u1/rituals/old-1', 'users/u1/rituals/old-2']);
  });

  it('keeps the old rituals when the profile write only times out', async () => {
    vi.mocked(setDoc).mockImplementation((ref) =>
      (ref as unknown as { path: string }).path.includes('/profile/')
        ? new Promise<void>(() => {})
        : Promise.resolve(),
    );

    const switching = executeSwitchToPack(pack, 'u1', currentRituals());
    const rejected = expect(switching).rejects.toThrow('Backend write timed out');
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await rejected;

    expect(deletedPaths().some((path) => path.endsWith('old-1'))).toBe(false);
  });
});
