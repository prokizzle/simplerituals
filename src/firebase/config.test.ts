import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getAuth,
  initializeAuth,
  onAuthStateChanged,
  signInAnonymously,
} = vi.hoisted(() => ({
  getAuth: vi.fn(() => ({ name: 'auth' })),
  initializeAuth: vi.fn(),
  onAuthStateChanged: vi.fn(),
  signInAnonymously: vi.fn(),
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({})),
}));
vi.mock('firebase/auth', () => ({
  initializeAuth,
  getAuth,
  getReactNativePersistence: vi.fn(() => ({})),
  signInAnonymously,
  onAuthStateChanged,
}));
vi.mock('firebase/firestore', () => ({ getFirestore: vi.fn(() => ({})) }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: vi.fn() }));

describe('firebase auth startup', () => {
  beforeEach(() => {
    vi.resetModules();
    initializeAuth.mockReset();
    getAuth.mockReset().mockReturnValue({ name: 'auth' });
    signInAnonymously.mockReset();
    onAuthStateChanged.mockReset();
  });

  it('refuses anonymous sign-in when persistence was not applied', async () => {
    initializeAuth.mockImplementation(() => {
      throw { code: 'auth/invalid-persistence' };
    });
    const { AuthPersistenceError, ensureAuthenticated } = await import('./config');
    await expect(ensureAuthenticated()).rejects.toBeInstanceOf(AuthPersistenceError);
    expect(getAuth).not.toHaveBeenCalled();
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it('signs in once when two callers race an empty session', async () => {
    initializeAuth.mockReturnValue({ name: 'auth' });
    let resolveSignIn!: (value: { user: { uid: string } }) => void;
    signInAnonymously.mockReturnValue(new Promise((resolve) => {
      resolveSignIn = resolve;
    }));
    onAuthStateChanged.mockImplementation((_auth: unknown, onChange: (user: null) => void) => {
      onChange(null);
      return () => {};
    });
    const { ensureAuthenticated } = await import('./config');
    const first = ensureAuthenticated();
    const second = ensureAuthenticated();
    resolveSignIn({ user: { uid: 'anon-1' } });
    await expect(Promise.all([first, second])).resolves.toEqual(['anon-1', 'anon-1']);
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });
});
