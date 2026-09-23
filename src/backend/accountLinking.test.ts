import { describe, it, expect, vi, beforeEach } from 'vitest';

// Facade selection test. Mock both impls + the credential builders + the linking
// gate so we can assert which backend runs per flag, and that the flag-off path
// is byte-identical to today (Firebase via credential builders → linkAccount).
const { linkAccount, appleCredential, googleCredential, sbLinkApple, sbLinkGoogle } = vi.hoisted(() => ({
  linkAccount: vi.fn(),
  appleCredential: vi.fn((tok: string, nonce: string) => ({ fbApple: tok, nonce })),
  googleCredential: vi.fn((tok: string) => ({ fbGoogle: tok })),
  sbLinkApple: vi.fn(),
  sbLinkGoogle: vi.fn(),
}));

vi.mock('../firebase/accountLinking', () => ({ linkAccount, appleCredential, googleCredential }));
vi.mock('../supabase/accountLinking', () => ({ linkApple: sbLinkApple, linkGoogle: sbLinkGoogle }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  linkAccount.mockReset();
  appleCredential.mockClear();
  googleCredential.mockClear();
  sbLinkApple.mockReset();
  sbLinkGoogle.mockReset();
});

describe('linkApple facade', () => {
  it('uses Firebase (credential builder → linkAccount) when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    linkAccount.mockResolvedValue({ status: 'linked', uid: 'anon' });
    const { linkApple } = await import('./accountLinking');
    const outcome = await linkApple('tok', 'raw');
    expect(appleCredential).toHaveBeenCalledWith('tok', 'raw');
    expect(linkAccount).toHaveBeenCalledWith({ fbApple: 'tok', nonce: 'raw' });
    expect(sbLinkApple).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'linked', uid: 'anon' });
  });

  it('uses Supabase (raw tokens) when the backend + linking are both on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', 'true');
    sbLinkApple.mockResolvedValue({ status: 'switched', uid: 'existing' });
    const { linkApple } = await import('./accountLinking');
    const outcome = await linkApple('tok', 'raw');
    expect(sbLinkApple).toHaveBeenCalledWith('tok', 'raw');
    expect(linkAccount).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'switched', uid: 'existing' });
  });

  it('self-disables (throws) on Supabase backend when manual linking is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', '');
    const { linkApple } = await import('./accountLinking');
    await expect(linkApple('tok', 'raw')).rejects.toBeTruthy();
    expect(sbLinkApple).not.toHaveBeenCalled();
  });
});

describe('linkGoogle facade', () => {
  it('uses Firebase (credential builder → linkAccount) when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    linkAccount.mockResolvedValue({ status: 'linked', uid: 'anon' });
    const { linkGoogle } = await import('./accountLinking');
    const outcome = await linkGoogle('gtok');
    expect(googleCredential).toHaveBeenCalledWith('gtok');
    expect(linkAccount).toHaveBeenCalledWith({ fbGoogle: 'gtok' });
    expect(sbLinkGoogle).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'linked', uid: 'anon' });
  });

  it('uses Supabase (raw token) when the backend + linking are both on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_MANUAL_LINKING', 'true');
    sbLinkGoogle.mockResolvedValue({ status: 'linked', uid: 'anon-preserved' });
    const { linkGoogle } = await import('./accountLinking');
    const outcome = await linkGoogle('gtok');
    expect(sbLinkGoogle).toHaveBeenCalledWith('gtok');
    expect(linkAccount).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'linked', uid: 'anon-preserved' });
  });
});
