import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  supabase: false,
  signOut: vi.fn(),
  signOutSupabase: vi.fn(),
  auth: { currentUser: { uid: 'u1' } } as object | null,
}));

vi.mock('./flags', () => ({
  get useSupabaseBackend() {
    return mocks.supabase;
  },
}));
vi.mock('./supabaseBackend', () => ({
  loadSupabaseBackend: async () => ({ signOutSupabase: mocks.signOutSupabase }),
}));
vi.mock('firebase/auth', () => ({ signOut: mocks.signOut }));
vi.mock('../firebase/config', () => ({
  get auth() {
    return mocks.auth;
  },
}));

import { signOutAccount } from './signOut';

describe('signOutAccount', () => {
  beforeEach(() => {
    mocks.supabase = false;
    mocks.auth = { currentUser: { uid: 'u1' } };
    mocks.signOut.mockReset().mockResolvedValue(undefined);
    mocks.signOutSupabase.mockReset().mockResolvedValue(undefined);
  });

  it('signs out of Firebase auth', async () => {
    await signOutAccount();
    expect(mocks.signOut).toHaveBeenCalledWith(mocks.auth);
  });

  it('rejects when auth never initialised', async () => {
    mocks.auth = null;
    await expect(signOutAccount()).rejects.toThrow(/not available/);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('signs out of Supabase when that backend is selected', async () => {
    mocks.supabase = true;
    await signOutAccount();
    expect(mocks.signOutSupabase).toHaveBeenCalledOnce();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});
