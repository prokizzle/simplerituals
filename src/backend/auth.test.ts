import { describe, it, expect, vi, beforeEach } from 'vitest';

// Auth facade selects Firebase (default) vs Supabase anon sign-in by the flag.
// Mock BOTH impls so neither real client is touched; resetModules + stubEnv so
// the module-level flag is re-read per case.
const { ensureFirebase, ensureSupabase, resumeMigration, resumeMerge } = vi.hoisted(() => ({
  ensureFirebase: vi.fn(),
  ensureSupabase: vi.fn(),
  resumeMigration: vi.fn(),
  resumeMerge: vi.fn(),
}));
vi.mock('../firebase/config', () => ({ ensureAuthenticated: ensureFirebase }));
vi.mock('../firebase/accountMigrationFlow', () => ({
  resumePendingAccountMigration: resumeMigration,
}));
vi.mock('../supabase/auth', () => ({ ensureSupabaseAuth: ensureSupabase }));
vi.mock('../supabase/accountMerge', () => ({ resumePendingAccountMerge: resumeMerge }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  ensureFirebase.mockReset();
  ensureSupabase.mockReset();
  resumeMigration.mockReset().mockResolvedValue(undefined);
  resumeMerge.mockReset().mockResolvedValue(undefined);
});

describe('ensureAuth facade', () => {
  it('uses Firebase ensureAuthenticated when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    ensureFirebase.mockResolvedValue('fb-uid');
    const { ensureAuth } = await import('./auth');
    await expect(ensureAuth()).resolves.toBe('fb-uid');
    expect(ensureFirebase).toHaveBeenCalledOnce();
    expect(resumeMigration).toHaveBeenCalledWith('fb-uid');
    expect(resumeMerge).not.toHaveBeenCalled();
    expect(ensureSupabase).not.toHaveBeenCalled();
  });

  it('uses Supabase ensureSupabaseAuth when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    ensureSupabase.mockResolvedValue('sb-uid');
    const { ensureAuth } = await import('./auth');
    await expect(ensureAuth()).resolves.toBe('sb-uid');
    expect(ensureSupabase).toHaveBeenCalledOnce();
    expect(ensureFirebase).not.toHaveBeenCalled();
    expect(resumeMigration).not.toHaveBeenCalled();
    // Symmetric with Firebase: an unfinished account switch is replayed before
    // the store loads, so the library never renders without the merged rituals.
    expect(resumeMerge).toHaveBeenCalledWith('sb-uid');
  });

  // A switched session whose anon data has not been merged is not one the store
  // should quietly carry on with — the rituals would silently be missing.
  it('propagates a failed Supabase merge resume instead of returning the uid', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    ensureSupabase.mockResolvedValue('sb-uid');
    resumeMerge.mockRejectedValue(new Error('rls denied'));
    const { ensureAuth } = await import('./auth');
    await expect(ensureAuth()).rejects.toThrow('rls denied');
  });
});
