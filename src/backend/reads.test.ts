import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fbRituals, fbCompletions, sbRituals, sbCompletions } = vi.hoisted(() => ({
  fbRituals: vi.fn(),
  fbCompletions: vi.fn(),
  sbRituals: vi.fn(),
  sbCompletions: vi.fn(),
}));
vi.mock('../store/ritualLoadOperations', () => ({ fetchRituals: fbRituals }));
vi.mock('../store/completionOperations', () => ({ fetchCompletions: fbCompletions }));
vi.mock('../supabase/reads', () => ({ fetchRitualsSupabase: sbRituals, fetchCompletionsSupabase: sbCompletions }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  fbRituals.mockReset();
  fbCompletions.mockReset();
  sbRituals.mockReset();
  sbCompletions.mockReset();
});

describe('loadRituals facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { loadRituals } = await import('./reads');
    await loadRituals('u');
    expect(fbRituals).toHaveBeenCalledWith('u');
    expect(sbRituals).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { loadRituals } = await import('./reads');
    await loadRituals('u');
    expect(sbRituals).toHaveBeenCalledWith('u');
    expect(fbRituals).not.toHaveBeenCalled();
  });
});

describe('loadCompletions facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { loadCompletions } = await import('./reads');
    await loadCompletions('u');
    expect(fbCompletions).toHaveBeenCalledWith('u', undefined);
    expect(sbCompletions).not.toHaveBeenCalled();
  });

  it('passes a server-only read through to Firebase', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { loadCompletions } = await import('./reads');
    await loadCompletions('u', { fromServer: true });
    expect(fbCompletions).toHaveBeenCalledWith('u', { fromServer: true });
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { loadCompletions } = await import('./reads');
    await loadCompletions('u');
    expect(sbCompletions).toHaveBeenCalledWith('u');
    expect(fbCompletions).not.toHaveBeenCalled();
  });
});
