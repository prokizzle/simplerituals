import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isAvailableAsync, signInAsync, digestStringAsync, linkApple } = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(),
  signInAsync: vi.fn(),
  digestStringAsync: vi.fn(),
  linkApple: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-apple-authentication', () => ({
  isAvailableAsync,
  signInAsync,
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
vi.mock('expo-crypto', () => ({
  randomUUID: () => 'raw-nonce',
  digestStringAsync,
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
vi.mock('../backend/accountLinking', () => ({ linkApple }));

import { isAppleSignInAvailable, signInWithApple } from './appleSignIn';

describe('Apple sign-in', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses the SDK 57 nonce flow and links the identity token', async () => {
    digestStringAsync.mockResolvedValue('hashed-nonce');
    signInAsync.mockResolvedValue({ identityToken: 'apple-token' });
    linkApple.mockResolvedValue({ status: 'linked', uid: 'u1' });

    await expect(signInWithApple()).resolves.toEqual({ status: 'linked', uid: 'u1' });
    expect(signInAsync).toHaveBeenCalledWith({
      requestedScopes: [0, 1],
      nonce: 'hashed-nonce',
    });
    expect(linkApple).toHaveBeenCalledWith('apple-token', 'raw-nonce');
  });

  it('reports native availability', async () => {
    isAvailableAsync.mockResolvedValue(true);
    await expect(isAppleSignInAvailable()).resolves.toBe(true);
  });

  it('rejects a response without an identity token', async () => {
    digestStringAsync.mockResolvedValue('hashed-nonce');
    signInAsync.mockResolvedValue({ identityToken: null });
    await expect(signInWithApple()).rejects.toThrow('Apple sign-in returned no identity token');
  });
});
