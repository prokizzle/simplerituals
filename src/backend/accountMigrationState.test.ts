import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  supabase: false,
  resume: vi.fn(),
  loadJournal: vi.fn(),
  resumeMerge: vi.fn(),
  loadPendingMerge: vi.fn(),
  report: vi.fn(),
}));

vi.mock('./flags', () => ({
  get useSupabaseBackend() {
    return mocks.supabase;
  },
}));
vi.mock('./supabaseBackend', () => ({
  loadSupabaseBackend: async () => ({
    resumePendingAccountMerge: mocks.resumeMerge,
    loadPendingMerge: mocks.loadPendingMerge,
  }),
}));
vi.mock('../firebase/accountMigrationFlow', () => ({ resumePendingAccountMigration: mocks.resume }));
vi.mock('../firebase/accountMigration', () => ({ loadMigrationJournal: mocks.loadJournal }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: mocks.report }));
vi.mock('../store/writeTimeout', () => ({ withWriteTimeout: <T>(p: Promise<T>) => p }));

import { settlePendingAccountMigration } from './accountMigrationState';

describe('settlePendingAccountMigration (goodparts-mal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.supabase = false;
    mocks.resume.mockResolvedValue(undefined);
    mocks.loadJournal.mockResolvedValue(null);
    mocks.resumeMerge.mockResolvedValue(undefined);
    mocks.loadPendingMerge.mockResolvedValue(null);
  });

  it('replays a Firebase switch for this uid and is true once no journal remains', async () => {
    expect(await settlePendingAccountMigration('u1')).toBe(true);
    expect(mocks.resume).toHaveBeenCalledWith('u1');
  });

  it('is false while a Firebase journal is still there', async () => {
    // e.g. a journal for another destination uid, which resume leaves alone.
    mocks.loadJournal.mockResolvedValue({ sourceUid: 'anon', destinationUid: 'other' });
    expect(await settlePendingAccountMigration('u1')).toBe(false);
  });

  it('is false, and reports, when the replay fails', async () => {
    mocks.resume.mockRejectedValue(new Error('offline'));
    expect(await settlePendingAccountMigration('u1')).toBe(false);
    expect(mocks.report).toHaveBeenCalledTimes(1);
  });

  it('replays a Supabase merge on that backend', async () => {
    mocks.supabase = true;
    expect(await settlePendingAccountMigration('u1')).toBe(true);
    expect(mocks.resumeMerge).toHaveBeenCalledWith('u1');
    expect(mocks.resume).not.toHaveBeenCalled();
  });

  it('is false while a Supabase merge is still pending', async () => {
    mocks.supabase = true;
    mocks.loadPendingMerge.mockResolvedValue({ destinationUid: 'u1' });
    expect(await settlePendingAccountMigration('u1')).toBe(false);
  });
});
