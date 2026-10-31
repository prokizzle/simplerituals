import type { User } from 'firebase/auth';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fbAll, fbAccount, fbAuthUser, sbAll, sbAccount } = vi.hoisted(() => ({
  fbAll: vi.fn(),
  fbAccount: vi.fn(),
  fbAuthUser: vi.fn(),
  sbAll: vi.fn(),
  sbAccount: vi.fn(),
}));
vi.mock('../firebase/dataReset', () => ({
  deleteAllUserData: fbAll,
  deleteAccount: fbAccount,
  deleteAuthUser: fbAuthUser,
}));
vi.mock('../supabase/dataReset', () => ({ deleteAllUserDataSupabase: sbAll, deleteAccountSupabase: sbAccount }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  fbAll.mockReset();
  fbAccount.mockReset();
  fbAuthUser.mockReset();
  sbAll.mockReset();
  sbAccount.mockReset();
});

describe('deleteAllUserData facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { deleteAllUserData } = await import('./dataReset');
    await deleteAllUserData('u');
    expect(fbAll).toHaveBeenCalledWith('u');
    expect(sbAll).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { deleteAllUserData } = await import('./dataReset');
    await deleteAllUserData('u');
    expect(sbAll).toHaveBeenCalledWith('u');
    expect(fbAll).not.toHaveBeenCalled();
  });
});

describe('deleteAccount facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { deleteAccount } = await import('./dataReset');
    await deleteAccount('u');
    expect(fbAccount).toHaveBeenCalledWith('u');
    expect(sbAccount).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { deleteAccount } = await import('./dataReset');
    await deleteAccount('u');
    expect(sbAccount).toHaveBeenCalledWith('u');
    expect(fbAccount).not.toHaveBeenCalled();
  });
});

describe('deleteAuthUser facade', () => {
  const user = { uid: 'u' } as User;

  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { deleteAuthUser } = await import('./dataReset');
    await deleteAuthUser(user);
    expect(fbAuthUser).toHaveBeenCalledWith(user);
  });

  it('rejects without calling Firebase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { deleteAuthUser } = await import('./dataReset');
    await expect(deleteAuthUser(user)).rejects.toThrow(
      'Account deletion is unavailable on the Supabase backend',
    );
    expect(fbAuthUser).not.toHaveBeenCalled();
  });
});
