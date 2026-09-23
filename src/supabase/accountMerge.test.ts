import { describe, it, expect, beforeEach, vi } from 'vitest';

// Style B (vi.hoisted). The journal is the only thing standing between a failed
// post-switch merge and the anon user's rituals being lost, so these cover what
// a later launch actually replays.
const { from, writeRitual, writeCompletion, storage } = vi.hoisted(() => ({
  from: vi.fn(),
  writeRitual: vi.fn(),
  writeCompletion: vi.fn(),
  storage: { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn() },
}));

vi.mock('./config', () => ({ supabase: { from } }));
vi.mock('../backend/writes', () => ({ writeRitual, writeCompletion }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

import { journalPendingMerge, loadPendingMerge, resumePendingAccountMerge } from './accountMerge';
import type { Ritual } from '../data/rituals';

const KEY = 'simplerituals.pendingAccountMerge';

const ritual = (id: string): Ritual => ({ id, n: id, sub: '', t: '07:00', tier: 'must', done: false });

const ritualRow = (id: string) => ({
  id,
  user_id: 'u',
  title: id,
  subtitle: '',
  display_time: '',
  tier: 'must',
  time_of_day: 'morning',
  position: 0,
  list_id: 'default-morning',
});

const pending = {
  destinationUid: 'existing-uid',
  anon: { rituals: { morning: [ritual('xa')], afternoon: [], evening: [] }, completions: [] },
};

// Thenable select-builder: supabase.from(t).select('*').eq(...) → { data, error }.
function rows(data: unknown[]) {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.eq = () => b;
  b.then = (res: (v: unknown) => void) => res({ data, error: null });
  return b;
}

beforeEach(() => {
  from.mockReset().mockImplementation((table: string) => rows(table === 'rituals' ? [ritualRow('xe')] : []));
  writeRitual.mockReset().mockResolvedValue(undefined);
  writeCompletion.mockReset().mockResolvedValue(undefined);
  storage.setItem.mockReset().mockResolvedValue(undefined);
  storage.getItem.mockReset().mockResolvedValue(null);
  storage.removeItem.mockReset().mockResolvedValue(undefined);
});

describe('journalPendingMerge', () => {
  it('reports the merge durable once it is stored', async () => {
    await expect(journalPendingMerge(pending)).resolves.toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith(KEY, JSON.stringify(pending));
  });

  // The caller is already mid-switch and cannot fail over storage; it only needs
  // to know whether the merge will survive to the next launch.
  it('reports not durable instead of throwing when storage rejects', async () => {
    storage.setItem.mockRejectedValue(new Error('storage full'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(journalPendingMerge(pending)).resolves.toBe(false);
    errSpy.mockRestore();
  });
});

describe('loadPendingMerge', () => {
  it('returns nothing when no merge is pending', async () => {
    await expect(loadPendingMerge()).resolves.toBeNull();
  });

  // A journal this build cannot replay would otherwise wedge every launch,
  // because ensureAuth propagates a resume failure.
  it('discards an unparseable journal so startup can recover', async () => {
    storage.getItem.mockResolvedValue('{not json');
    await expect(loadPendingMerge()).resolves.toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith(KEY);
  });

  it('discards a journal whose shape no longer matches', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify({ destinationUid: 'existing-uid' }));
    await expect(loadPendingMerge()).resolves.toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith(KEY);
  });
});

describe('resumePendingAccountMerge', () => {
  it('does nothing when no merge is pending', async () => {
    await resumePendingAccountMerge('existing-uid');
    expect(writeRitual).not.toHaveBeenCalled();
  });

  it('merges the journalled anon side into the destination account and clears it', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify(pending));

    await resumePendingAccountMerge('existing-uid');

    // Existing account leads, the journalled anon ritual is appended.
    expect(writeRitual.mock.calls.map((c) => c[0].id)).toEqual(['xe', 'xa']);
    expect(writeRitual.mock.calls.every((c) => c[3] === 'existing-uid')).toBe(true);
    expect(storage.removeItem).toHaveBeenCalledWith(KEY);
  });

  // Signing in as anyone else means a second switch or a fresh anonymous
  // session. Writing one user's rituals into another's account is worse than
  // waiting for the account the journal names.
  it('leaves the journal alone for a uid it was not written for', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify(pending));

    await resumePendingAccountMerge('someone-else');

    expect(writeRitual).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  // Keeping the journal is the whole point: a merge that failed again must stay
  // replayable rather than being dropped on its first bad launch.
  it('keeps the journal when the merge fails again', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify(pending));
    writeRitual.mockRejectedValue(new Error('rls denied'));

    await expect(resumePendingAccountMerge('existing-uid')).rejects.toThrow('rls denied');
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
});
