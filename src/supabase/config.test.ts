import { describe, it, expect, vi, beforeEach } from 'vitest';

const { createClient } = vi.hoisted(() => ({
  // `from` reads `this.marker` so a lost binding would surface as undefined.
  createClient: vi.fn(() => ({
    marker: 'real',
    auth: {},
    from(table: string) {
      return { table, owner: (this as { marker?: string }).marker };
    },
  })),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('@supabase/supabase-js', () => ({ createClient }));

describe('isSupabaseConfigured', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    createClient.mockClear();
  });

  it('is false when url or key is unset (no fallback)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', '');
    const mod = await import('./config');
    expect(mod.isSupabaseConfigured).toBe(false);
  });

  it('is true when both url and key are set', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', 'pk_test');
    const mod = await import('./config');
    expect(mod.isSupabaseConfigured).toBe(true);
  });

  it('does not construct the client at import (lazy init)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', 'pk_test');
    await import('./config');
    // Import must stay side-effect-safe: createClient throws 'supabaseUrl is
    // required' when unset, and this module is on the store's cold-start chain.
    expect(createClient).not.toHaveBeenCalled();
  });

  it('builds the client against the app_simplerituals schema on first use', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', 'pk_test');
    const mod = await import('./config');
    // Trigger the lazy construction via a property access on the proxy.
    void mod.supabase.auth;
    // Guards the load-bearing schema string + session options for later phases.
    expect(createClient).toHaveBeenCalledWith(
      'https://x.supabase.co',
      'pk_test',
      expect.objectContaining({
        db: { schema: 'app_simplerituals' },
        auth: expect.objectContaining({ persistSession: true, detectSessionInUrl: false }),
      }),
    );
  });

  it('proxies `in` checks and preserves method binding when destructured', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', 'pk_test');
    const mod = await import('./config');
    // `has` trap routes membership checks to the real client (not the empty target).
    expect('from' in mod.supabase).toBe(true);
    // Method stays bound to the real client even when pulled off the proxy.
    const { from } = mod.supabase;
    expect(from('rituals')).toEqual({ table: 'rituals', owner: 'real' });
  });
});
