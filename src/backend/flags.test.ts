import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('useSupabaseBackend', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it('defaults to false (Firebase) when unset', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    expect((await import('./flags')).useSupabaseBackend).toBe(false);
  });

  it('is true only for the literal string "true"', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    expect((await import('./flags')).useSupabaseBackend).toBe(true);
  });

  it('treats other truthy strings as false', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '1');
    expect((await import('./flags')).useSupabaseBackend).toBe(false);
  });

  it('cannot enable Supabase in a production bundle', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    expect((await import('./flags')).useSupabaseBackend).toBe(false);
  });
});
