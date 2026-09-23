import { describe, it, expect, vi, beforeEach } from 'vitest';

// Manual Linking is a Supabase dashboard toggle that cannot be auto-checked from
// the client, so it is gated behind an env flag mirroring isRevenueCatConfigured:
// strict === 'true', default OFF (self-disable). Until on, the Supabase link path
// stays disabled even when the backend is otherwise Supabase.
describe('isLinkingEnabled', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it('defaults to false when unset (no fallback)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', '');
    expect((await import('./linkingConfig')).isLinkingEnabled).toBe(false);
  });

  it('is true only for the literal string "true"', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', 'true');
    expect((await import('./linkingConfig')).isLinkingEnabled).toBe(true);
  });

  it('treats other truthy strings as false (strict equality)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', '1');
    expect((await import('./linkingConfig')).isLinkingEnabled).toBe(false);
  });
});
