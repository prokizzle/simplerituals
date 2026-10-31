import { describe, it, expect, vi, beforeEach } from 'vitest';

// Auth facade selects Firebase (default) vs Supabase anon sign-in by the flag.
// Mock BOTH impls so neither real client is touched; resetModules + stubEnv so
// the module-level flag is re-read per case.
const { ensureFirebase, ensureSupabase, resumeMigration, resumeMerge, ensureBound } = vi.hoisted(() => ({
  ensureBound: vi.fn(),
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
vi.mock('../supabase/appSessionBind', () => ({ ensureAppSessionBound: ensureBound }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  ensureFirebase.mockReset();
  ensureSupabase.mockReset();
  resumeMigration.mockReset().mockResolvedValue(undefined);
  resumeMerge.mockReset().mockResolvedValue(undefined);
  ensureBound.mockReset().mockResolvedValue('done');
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
    // Release builds run here: the session bind (SIM-236) stays dormant.
    expect(ensureBound).not.toHaveBeenCalled();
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

  it('awaits the session bind (SIM-236) after the Supabase sign-in, before the merge replay', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const order: string[] = [];
    ensureSupabase.mockImplementation(async () => {
      order.push('auth');
      return 'sb-uid';
    });
    let settle: (value: string) => void = () => undefined;
    ensureBound.mockImplementation(() => new Promise<string>((resolve) => {
      order.push('bind');
      settle = resolve;
    }));
    resumeMerge.mockImplementation(async () => {
      order.push('merge');
    });
    const { ensureAuth } = await import('./auth');
    const pending = ensureAuth();
    // The Supabase backend loads through a dynamic import first (SIM-210), so wait for the bind.
    await vi.waitFor(() => expect(order).toContain('bind'));
    expect(order).toEqual(['auth', 'bind']);
    settle('done');
    await expect(pending).resolves.toBe('sb-uid');
    expect(order).toEqual(['auth', 'bind', 'merge']);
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
