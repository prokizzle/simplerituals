import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { MockInstance } from 'vitest';

const m = vi.hoisted(() => ({
  initializeApp: vi.fn(),
  deleteApp: vi.fn(),
  initializeAuth: vi.fn(),
  signInWithCredential: vi.fn(),
}));
const inMemoryPersistence = vi.hoisted(() => ({ type: 'NONE' }));

vi.mock('firebase/app', () => ({ initializeApp: m.initializeApp, deleteApp: m.deleteApp }));
vi.mock('firebase/auth', () => ({
  inMemoryPersistence,
  initializeAuth: m.initializeAuth,
  signInWithCredential: m.signInWithCredential,
}));

import * as Sentry from '@sentry/react-native';
import { signInDetached } from './destinationSession';

const OPTIONS = { apiKey: 'test-key', projectId: 'demo-sim218', appId: '1:1:web:1' };
const PRIMARY = { app: { options: OPTIONS } } as never;
const CREDENTIAL = { providerId: 'apple.com' } as never;
const DETACHED_APP = { name: 'detached' };
const DETACHED_AUTH = { app: DETACHED_APP };
let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset());
  vi.mocked(Sentry.captureException).mockClear();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  m.initializeApp.mockReturnValue(DETACHED_APP);
  m.initializeAuth.mockReturnValue(DETACHED_AUTH);
  m.deleteApp.mockResolvedValue(undefined);
  m.signInWithCredential.mockResolvedValue({ user: { uid: 'existing-uid' } });
});

afterEach(() => consoleError.mockRestore());

describe('signInDetached', () => {
  it('signs in on its own app and in-memory Auth, leaving the primary session alone', async () => {
    const session = await signInDetached(PRIMARY, CREDENTIAL);

    expect(m.initializeApp).toHaveBeenCalledWith(OPTIONS, expect.stringMatching(/^account-switch-[a-z0-9]+$/));
    expect(m.initializeAuth).toHaveBeenCalledWith(DETACHED_APP, { persistence: inMemoryPersistence });
    expect(m.signInWithCredential).toHaveBeenCalledWith(DETACHED_AUTH, CREDENTIAL);
    expect(session.user).toEqual({ uid: 'existing-uid' });
    expect(m.deleteApp).not.toHaveBeenCalled();

    await session.dispose();
    expect(m.deleteApp).toHaveBeenCalledWith(DETACHED_APP);
  });

  it('names each detached app afresh, so a leftover one can never collide', async () => {
    await signInDetached(PRIMARY, CREDENTIAL);
    await signInDetached(PRIMARY, CREDENTIAL);
    const [[, first], [, second]] = m.initializeApp.mock.calls;
    expect(first).not.toBe(second);
  });

  it('deletes the detached app and rethrows the sign-in error when the sign-in fails', async () => {
    const refused = { code: 'auth/invalid-credential' };
    m.signInWithCredential.mockRejectedValue(refused);
    await expect(signInDetached(PRIMARY, CREDENTIAL)).rejects.toBe(refused);
    expect(m.deleteApp).toHaveBeenCalledWith(DETACHED_APP);
  });

  it('still rethrows the sign-in error when tearing the app down fails too', async () => {
    const refused = { code: 'auth/invalid-credential' };
    m.signInWithCredential.mockRejectedValue(refused);
    m.deleteApp.mockRejectedValue(new Error('app/app-deleted'));
    await expect(signInDetached(PRIMARY, CREDENTIAL)).rejects.toBe(refused);
    expect(consoleError).toHaveBeenCalledWith('Detached auth teardown failed', expect.any(Error));
  });

  it('reports a failed teardown rather than failing a finished switch with it', async () => {
    m.deleteApp.mockRejectedValue(new Error('app/app-deleted'));
    const session = await signInDetached(PRIMARY, CREDENTIAL);
    await expect(session.dispose()).resolves.toBeUndefined();
    expect(Sentry.captureException).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith('Detached auth teardown failed', expect.any(Error));
  });
});
