import { describe, it, expect, vi, beforeEach } from 'vitest';

// Regression: the default shipped build runs with the Supabase backend flag OFF
// and EXPO_PUBLIC_SUPABASE_URL/_KEY UNSET. The store's static import chain
// (App → ritualStore → backend/reads) is reached unconditionally on every cold
// start, so importing it must NOT throw. supabase/config is now reached only
// through loadSupabaseBackend (Decision 033), and its import must stay safe too.
// @supabase/supabase-js is intentionally UNMOCKED here so a real eager
// createClient (which throws 'supabaseUrl is required' on empty url) surfaces.
// AsyncStorage is a native module unavailable under jsdom, so it stays mocked.
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

describe('backend import safety (flag off, env unset)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', '');
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
  });

  it('imports the backend read facade without constructing the Supabase client', async () => {
    await expect(import('./reads')).resolves.toBeDefined();
  });

  it('imports the Supabase config module without throwing', async () => {
    await expect(import('../supabase/config')).resolves.toBeDefined();
  });
});
