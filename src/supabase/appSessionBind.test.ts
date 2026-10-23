import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeAccessToken } from './fakeAccessToken.testutil';

// The production wiring (SIM-236): supabase-js, Sentry and AsyncStorage are mocked; the bind rules
// themselves run for real. The flag is read at import, so each case re-imports under its own env.
const { invoke, getSession, refreshSession, storage, sentry } = vi.hoisted(() => ({
  invoke: vi.fn(),
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  storage: { getItem: vi.fn(), setItem: vi.fn() },
  sentry: { addBreadcrumb: vi.fn(), captureMessage: vi.fn(), captureException: vi.fn() },
}));

vi.mock('./config', () => ({
  supabase: { auth: { getSession, refreshSession }, functions: { invoke } },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('@sentry/react-native', () => sentry);

const anonymous = { access_token: fakeAccessToken({ session_id: 'sid-1', is_anonymous: true }) };
const permanent = { access_token: fakeAccessToken({ session_id: 'sid-2', is_anonymous: false }) };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function load(useSupabase: boolean) {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', useSupabase ? 'true' : '');
  return import('./appSessionBind');
}

beforeEach(() => {
  vi.unstubAllEnvs();
  invoke.mockReset().mockResolvedValue({ error: null });
  getSession.mockReset().mockResolvedValue({ data: { session: anonymous } });
  refreshSession.mockReset().mockResolvedValue({ error: null });
  storage.getItem.mockReset().mockResolvedValue(null);
  storage.setItem.mockReset().mockResolvedValue(undefined);
  sentry.addBreadcrumb.mockReset();
  sentry.captureMessage.mockReset();
  sentry.captureException.mockReset();
});

describe('appSessionBind on the Firebase path (release builds)', () => {
  it('binds nothing and never touches supabase-js', async () => {
    const { ensureAppSessionBound, bindAppSignIn } = await load(false);
    await expect(ensureAppSessionBound()).resolves.toBe('not-bound');
    await expect(
      bindAppSignIn(anonymous, { provider: 'apple', idToken: 'apple-tok', nonce: 'raw' }, 'linkIdentity'),
    ).resolves.toBe('not-bound');
    expect(getSession).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    expect(storage.getItem).not.toHaveBeenCalled();
  });
});

describe('appSessionBind on the Supabase path', () => {
  it('binds an unbound anonymous session as simplerituals, stores its marker and refreshes', async () => {
    const { ensureAppSessionBound } = await load(true);
    await expect(ensureAppSessionBound()).resolves.toBe('done');
    expect(invoke).toHaveBeenCalledWith('bind-session', expect.objectContaining({
      body: { app: 'simplerituals' },
      headers: { Authorization: `Bearer ${anonymous.access_token}` },
    }));
    expect(storage.setItem).toHaveBeenCalledWith('simplerituals:bound:sid-1', '1');
    await flush();
    expect(refreshSession).toHaveBeenCalledOnce();
  });

  it('does not post again for a session an earlier launch bound', async () => {
    storage.getItem.mockResolvedValue('1');
    const { ensureAppSessionBound } = await load(true);
    await expect(ensureAppSessionBound()).resolves.toBe('marked');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('leaves a permanent session to its sign-in: no asserted bind', async () => {
    getSession.mockResolvedValue({ data: { session: permanent } });
    const { ensureAppSessionBound } = await load(true);
    await expect(ensureAppSessionBound()).resolves.toBe('not-eligible');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('reads an unreadable marker as unbound, and a failed marker write only leaves a breadcrumb', async () => {
    storage.getItem.mockRejectedValue(new Error('storage'));
    storage.setItem.mockRejectedValue(new Error('storage'));
    const { ensureAppSessionBound } = await load(true);
    await expect(ensureAppSessionBound()).resolves.toBe('done');
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ message: 'bind marker not saved' }));
  });

  it('answers error and leaves a breadcrumb when the live session cannot be read', async () => {
    getSession.mockRejectedValue(new Error('storage'));
    const { ensureAppSessionBound } = await load(true);
    await expect(ensureAppSessionBound()).resolves.toBe('error');
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ message: 'launch bind failed' }));
    expect(invoke).not.toHaveBeenCalled();
  });

  it('binds a sign-in session with its Apple id_token and raw nonce', async () => {
    const { bindAppSignIn } = await load(true);
    await expect(
      bindAppSignIn(permanent, { provider: 'apple', idToken: 'apple-tok', nonce: 'raw' }, 'linkIdentity'),
    ).resolves.toBe('done');
    expect(invoke.mock.calls[0][1].body).toEqual({
      app: 'simplerituals', provider: 'apple', id_token: 'apple-tok', nonce: 'raw',
    });
  });

  it('skips a Google sign-in without posting: Simple Rituals is Apple-only', async () => {
    const { bindAppSignIn } = await load(true);
    await expect(
      bindAppSignIn(permanent, { provider: 'google', idToken: 'google-tok' }, 'signInWithIdToken'),
    ).resolves.toBe('skipped');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('reports a refusal through Sentry as a fresh message, never the token', async () => {
    invoke.mockResolvedValue({
      error: Object.assign(new Error('non-2xx'), {
        name: 'FunctionsHttpError',
        context: { status: 403, json: async () => ({ error: 'app_mismatch' }) },
      }),
    });
    const { bindAppSignIn } = await load(true);
    await expect(
      bindAppSignIn(permanent, { provider: 'apple', idToken: 'apple-tok-SECRET', nonce: 'raw-SECRET' }, 'linkIdentity'),
    ).resolves.toBe('refused');
    expect(sentry.captureMessage).toHaveBeenCalledOnce();
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toMatch(/SECRET/);
  });

  it('reports an outage that outlives its retry as a fresh Error', async () => {
    invoke.mockResolvedValue({ error: Object.assign(new Error('down'), { name: 'FunctionsFetchError' }) });
    const { bindAppSignIn } = await load(true);
    await expect(
      bindAppSignIn(permanent, { provider: 'apple', idToken: 'apple-tok' }, 'linkIdentity'),
    ).resolves.toBe('failed');
    expect(sentry.captureException).toHaveBeenCalledOnce();
    expect(sentry.captureException.mock.calls[0][0]).toBeInstanceOf(Error);
  }, 10_000);
});
