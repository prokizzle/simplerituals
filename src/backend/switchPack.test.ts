import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fbSwitch, sbSwitch } = vi.hoisted(() => ({ fbSwitch: vi.fn(), sbSwitch: vi.fn() }));
vi.mock('../store/packOperations', () => ({ executeSwitchToPack: fbSwitch }));
vi.mock('../supabase/switchPack', () => ({ executeSwitchToPackSupabase: sbSwitch }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  fbSwitch.mockReset();
  sbSwitch.mockReset();
});

const pack = { id: 'slow', name: '', sub: '', by: '', count: 0, free: true, tone: 'morning' as const, icon: '', rituals: [] };
const current = { morning: [], afternoon: [], evening: [] };

describe('switchToPack facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { switchToPack } = await import('./switchPack');
    await switchToPack(pack, 'u', current);
    expect(fbSwitch).toHaveBeenCalledWith(pack, 'u', current);
    expect(sbSwitch).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { switchToPack } = await import('./switchPack');
    await switchToPack(pack, 'u', current);
    expect(sbSwitch).toHaveBeenCalledWith(pack, 'u', current);
    expect(fbSwitch).not.toHaveBeenCalled();
  });
});
