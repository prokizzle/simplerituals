import { describe, it, expect, vi, type Mocked } from 'vitest';
import { fakeAccessToken } from './fakeAccessToken.testutil';
import {
  BIND_SESSION_FUNCTION,
  createSessionBinder,
  type BindClient,
  type BindReporter,
  type SessionBinderDeps,
} from './sessionBind';

const ID_TOKEN = 'apple.id.token-SECRET';
const RAW_NONCE = 'raw-nonce-SECRET';
const minted = { access_token: fakeAccessToken({ session_id: 'sid-1', is_anonymous: true }) };

function httpError(status: number, body?: unknown) {
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: { status, json: async () => body },
  });
}

function namedError(name: string) {
  return Object.assign(new Error('transport'), { name });
}

function makeDeps(overrides: Partial<SessionBinderDeps> = {}) {
  const client: Mocked<BindClient> = {
    invoke: vi.fn(async () => ({ error: null })),
    getSession: vi.fn(async () => minted),
    refreshSession: vi.fn(async () => ({ error: null })),
  };
  const reporter: Mocked<BindReporter> = {
    breadcrumb: vi.fn(),
    message: vi.fn(),
    exception: vi.fn(),
  };
  const deps: SessionBinderDeps = {
    app: 'simplerituals',
    client,
    reporter,
    isSignInActive: () => false,
    timeoutMs: 1000,
    retryDelayMs: 0,
    ...overrides,
  };
  return { client, reporter, deps, binder: createSessionBinder(deps) };
}

/** Everything the reporter saw, serialized, so no secret can hide in a nested field. */
function reported(reporter: Mocked<BindReporter>): string {
  return JSON.stringify([
    reporter.breadcrumb.mock.calls,
    reporter.message.mock.calls,
    reporter.exception.mock.calls,
  ]);
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('bindMintedSession', () => {
  it('posts an asserted bind for an anonymous session with the minted token', async () => {
    const { client, binder } = makeDeps();
    await expect(binder.bindMintedSession(minted, null, 'anonymousSignIn')).resolves.toBe('done');
    expect(client.invoke).toHaveBeenCalledWith(BIND_SESSION_FUNCTION, {
      body: { app: 'simplerituals' },
      headers: { Authorization: `Bearer ${minted.access_token}` },
      signal: expect.any(Object),
    });
  });

  it('posts the Apple id_token with the raw nonce, and never reports either', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(403, { error: 'nonce_mismatch' }) });
    const evidence = { provider: 'apple' as const, idToken: ID_TOKEN, nonce: RAW_NONCE };
    await expect(binder.bindMintedSession(minted, evidence, 'linkIdentity')).resolves.toBe('refused');
    expect(client.invoke.mock.calls[0][1].body).toEqual({
      app: 'simplerituals',
      provider: 'apple',
      id_token: ID_TOKEN,
      nonce: RAW_NONCE,
    });
    expect(reporter.message).toHaveBeenCalledWith('bind-session refused', 'warning', {
      flow: 'bindSession',
      site: 'linkIdentity',
      provider: 'apple',
      status: '403',
      code: 'nonce_mismatch',
    });
    expect(reported(reporter)).not.toMatch(/SECRET/);
  });

  it('omits the nonce field when the sign-in had none', async () => {
    const { client, binder } = makeDeps();
    await binder.bindMintedSession(minted, { provider: 'apple', idToken: ID_TOKEN }, 'signInWithIdToken');
    expect(client.invoke.mock.calls[0][1].body).toEqual({ app: 'simplerituals', provider: 'apple', id_token: ID_TOKEN });
  });

  it('skips a Google token without posting: Simple Rituals is Apple-only (GOO-822)', async () => {
    const { client, reporter, binder } = makeDeps();
    const outcome = await binder.bindMintedSession(minted, { provider: 'google', idToken: ID_TOKEN }, 'linkIdentity');
    expect(outcome).toBe('skipped');
    expect(client.invoke).not.toHaveBeenCalled();
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session skipped: provider not bindable',
      { site: 'linkIdentity', provider: 'google' },
      'info',
    );
    expect(reported(reporter)).not.toMatch(/SECRET/);
  });

  it.each([null, undefined, { access_token: '' }])('skips without a session (%p)', async (session) => {
    const { client, reporter, binder } = makeDeps();
    await expect(binder.bindMintedSession(session, null, 'launch')).resolves.toBe('skipped');
    expect(client.invoke).not.toHaveBeenCalled();
    expect(reporter.breadcrumb).toHaveBeenCalledWith('bind-session skipped: no session', { site: 'launch' }, 'info');
  });

  it('settles a 409 conflict as done with a warning breadcrumb', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(409, { error: 'conflict' }) });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('done');
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session conflict',
      { site: 'launch', status: 409, code: 'conflict' },
      'warning',
    );
    expect(reporter.exception).not.toHaveBeenCalled();
    expect(reporter.message).not.toHaveBeenCalled();
  });

  it('reports a 404 as a breadcrumb, not an exception', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(404, 'Not Found') });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('absent');
    expect(reporter.breadcrumb).toHaveBeenCalledWith('bind-session absent', { site: 'launch', status: 404 }, 'info');
    expect(reporter.exception).not.toHaveBeenCalled();
    expect(reporter.message).not.toHaveBeenCalled();
    expect(client.invoke).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, 'session_gone'],
    [403, 'not_anonymous'],
  ])('skips quietly on %i %s', async (status, code) => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(status, { error: code }) });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('skipped');
    expect(reporter.breadcrumb).toHaveBeenCalledWith('bind-session skipped', { site: 'launch', status, code }, 'info');
    expect(reporter.message).not.toHaveBeenCalled();
  });

  it.each([
    [400, { error: 'invalid_body' }, 'error', 'invalid_body'],
    [405, { error: 'method_not_allowed' }, 'error', 'method_not_allowed'],
    [403, { error: 'app_mismatch' }, 'warning', 'app_mismatch'],
    [422, { error: 'something new', detail: ID_TOKEN }, 'warning', 'other'],
    [403, ['not', 'an', 'object'], 'warning', 'other'],
    [403, null, 'warning', 'other'],
  ])('reports %i as a refusal (%j)', async (status, body, level, code) => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(status, body) });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('refused');
    expect(reporter.message).toHaveBeenCalledWith('bind-session refused', level, {
      flow: 'bindSession',
      site: 'launch',
      provider: 'none',
      status: String(status),
      code,
    });
    expect(client.invoke).toHaveBeenCalledTimes(1);
    expect(reported(reporter)).not.toMatch(/SECRET/);
  });

  it('reads an unparseable error body as unreadable', async () => {
    const { client, reporter, binder } = makeDeps();
    const error = Object.assign(new Error('x'), {
      name: 'FunctionsHttpError',
      context: { status: 403, json: async () => { throw new SyntaxError('bad json'); } },
    });
    client.invoke.mockResolvedValueOnce({ error });
    await binder.bindMintedSession(minted, null, 'launch');
    expect(reporter.message.mock.calls[0][2].code).toBe('unreadable');
  });

  it('retries a 503 once and binds on the second attempt', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error: httpError(503, { error: 'provider_keys_unavailable' }) });
    const evidence = { provider: 'apple' as const, idToken: ID_TOKEN, nonce: RAW_NONCE };
    await expect(binder.bindMintedSession(minted, evidence, 'linkIdentity')).resolves.toBe('done');
    expect(client.invoke).toHaveBeenCalledTimes(2);
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session retry',
      { site: 'linkIdentity', status: 503, code: 'provider_keys_unavailable' },
      'warning',
    );
    expect(reporter.exception).not.toHaveBeenCalled();
  });

  it('reports one exception after the retry also meets an outage', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke
      .mockResolvedValueOnce({ error: httpError(503, { error: 'auth_unavailable' }) })
      .mockResolvedValueOnce({ error: namedError('FunctionsFetchError') });
    await expect(binder.bindMintedSession(minted, null, 'anonymousSignIn')).resolves.toBe('failed');
    expect(client.invoke).toHaveBeenCalledTimes(2);
    expect(reporter.exception).toHaveBeenCalledTimes(1);
    expect(reporter.exception).toHaveBeenCalledWith('bind-session failed', {
      flow: 'bindSession',
      site: 'anonymousSignIn',
      provider: 'none',
      failure: 'FunctionsFetchError',
    });
  });

  it('treats a thrown invoke and an unknown error as transport failures', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke
      .mockRejectedValueOnce(namedError('FunctionsRelayError'))
      .mockRejectedValueOnce('not even an Error');
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('failed');
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session retry',
      { site: 'launch', failure: 'FunctionsRelayError' },
      'warning',
    );
    expect(reporter.exception.mock.calls[0][1]).toMatchObject({ failure: 'other' });
  });

  it('reports an outage status and code when the retry runs out on a 5xx', async () => {
    const { client, reporter, binder } = makeDeps();
    client.invoke.mockResolvedValue({ error: httpError(502, 'Bad Gateway') });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('failed');
    expect(reporter.exception.mock.calls[0][1]).toMatchObject({ status: '502', code: 'other' });
  });

  it('gives up at the deadline, reports once, and stays quiet when the abandoned run settles', async () => {
    let finish: (value: { error: unknown }) => void = () => undefined;
    const { client, reporter, binder } = makeDeps({ timeoutMs: 5 });
    client.invoke.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('failed');
    expect(reporter.exception).toHaveBeenCalledWith('bind-session failed', {
      flow: 'bindSession',
      site: 'launch',
      provider: 'none',
      failure: 'timeout',
    });
    finish({ error: namedError('FunctionsFetchError') });
    await flush();
    expect(reporter.exception).toHaveBeenCalledTimes(1);
    expect(client.invoke).toHaveBeenCalledTimes(1);
  });

  it('names the outage the deadline cut short, and does not retry after it', async () => {
    const { client, reporter, binder } = makeDeps({ timeoutMs: 20, retryDelayMs: 10_000 });
    client.invoke.mockResolvedValueOnce({ error: httpError(503, { error: 'provider_keys_unavailable' }) });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('failed');
    expect(reporter.exception).toHaveBeenCalledWith('bind-session failed', {
      flow: 'bindSession',
      site: 'launch',
      provider: 'none',
      failure: 'timeout',
      status: '503',
      code: 'provider_keys_unavailable',
    });
    await flush();
    expect(client.invoke).toHaveBeenCalledTimes(1);
  });

  it('names a transport failure the deadline cut short under last_failure', async () => {
    const { client, reporter, binder } = makeDeps({ timeoutMs: 20, retryDelayMs: 10_000 });
    client.invoke.mockResolvedValueOnce({ error: namedError('FunctionsFetchError') });
    await binder.bindMintedSession(minted, null, 'launch');
    expect(reporter.exception.mock.calls[0][1]).toEqual({
      flow: 'bindSession',
      site: 'launch',
      provider: 'none',
      failure: 'timeout',
      last_failure: 'FunctionsFetchError',
    });
  });

  it('binds with the default deadline and retry delay', async () => {
    const { binder } = makeDeps({ timeoutMs: undefined, retryDelayMs: undefined });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('done');
  });

  it('never throws, even when the reporter does', async () => {
    const { client, binder } = makeDeps({
      reporter: {
        breadcrumb: () => { throw new Error('sentry down'); },
        message: () => { throw new Error('sentry down'); },
        exception: () => { throw new Error('sentry down'); },
      },
    });
    client.invoke.mockResolvedValueOnce({ error: httpError(400, { error: 'invalid_body' }) });
    await expect(binder.bindMintedSession(minted, null, 'launch')).resolves.toBe('refused');
    await expect(binder.bindMintedSession(null, null, 'launch')).resolves.toBe('skipped');
  });
});

describe('bindAndRefresh', () => {
  it('starts a refresh after a done bind, without awaiting it', async () => {
    let finishRefresh: () => void = () => undefined;
    const { client, binder } = makeDeps();
    client.refreshSession.mockImplementationOnce(() => new Promise((resolve) => {
      finishRefresh = () => resolve({ error: null });
    }));
    await expect(binder.bindAndRefresh(minted, null, 'anonymousSignIn')).resolves.toBe('done');
    await flush();
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
    finishRefresh();
  });

  it.each([
    ['absent', httpError(404)],
    ['refused', httpError(403, { error: 'app_mismatch' })],
  ])('does not refresh after %s', async (_outcome, error) => {
    const { client, binder } = makeDeps();
    client.invoke.mockResolvedValueOnce({ error });
    await binder.bindAndRefresh(minted, null, 'launch');
    await flush();
    expect(client.refreshSession).not.toHaveBeenCalled();
  });

  it('skips the refresh when the live session is another one', async () => {
    const { client, reporter, binder } = makeDeps();
    client.getSession.mockResolvedValueOnce({ access_token: fakeAccessToken({ session_id: 'sid-other' }) });
    await binder.bindAndRefresh(minted, null, 'launch');
    await flush();
    expect(client.refreshSession).not.toHaveBeenCalled();
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session refresh skipped: session changed',
      { site: 'launch' },
      'info',
    );
  });

  it('skips the refresh when no session is live', async () => {
    const { client, binder } = makeDeps();
    client.getSession.mockResolvedValueOnce(null);
    await binder.bindAndRefresh(minted, null, 'launch');
    await flush();
    expect(client.refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes a rotated token of the same session', async () => {
    const { client, binder } = makeDeps();
    client.getSession.mockResolvedValueOnce({
      access_token: fakeAccessToken({ session_id: 'sid-1', is_anonymous: true, iat: 2 }),
    });
    await binder.bindAndRefresh(minted, null, 'launch');
    await flush();
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('matches an undecodable token only by identity', async () => {
    const opaque = { access_token: 'opaque-token' };
    const { client, binder } = makeDeps();
    client.getSession.mockResolvedValueOnce(opaque);
    await binder.bindAndRefresh(opaque, null, 'launch');
    await flush();
    expect(client.refreshSession).toHaveBeenCalledTimes(1);

    client.getSession.mockResolvedValueOnce({ access_token: 'another-opaque-token' });
    await binder.bindAndRefresh(opaque, null, 'launch');
    await flush();
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('defers to an active sign-in for launch and anonymous binds', async () => {
    const { client, reporter, binder } = makeDeps({ isSignInActive: () => true });
    await binder.bindAndRefresh(minted, null, 'launch');
    await flush();
    expect(client.refreshSession).not.toHaveBeenCalled();
    expect(reporter.breadcrumb).toHaveBeenCalledWith(
      'bind-session refresh skipped: sign-in active',
      { site: 'launch' },
      'info',
    );
  });

  it('reads a sign-in predicate that throws as a sign-in running', async () => {
    const { client, binder } = makeDeps({ isSignInActive: () => { throw new Error('boom'); } });
    await binder.bindAndRefresh(minted, null, 'anonymousSignIn');
    await flush();
    expect(client.refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes after the sign-in that minted the session, though that sign-in is still active', async () => {
    const { client, binder } = makeDeps({ isSignInActive: () => true });
    const evidence = { provider: 'apple' as const, idToken: ID_TOKEN, nonce: RAW_NONCE };
    await binder.bindAndRefresh(minted, evidence, 'linkIdentity');
    await binder.bindAndRefresh(minted, evidence, 'signInWithIdToken');
    await flush();
    expect(client.refreshSession).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['refreshSession answers an error', (c: Mocked<BindClient>) => c.refreshSession.mockResolvedValueOnce({ error: new Error('x') })],
    ['refreshSession throws', (c: Mocked<BindClient>) => c.refreshSession.mockRejectedValueOnce(new Error('x'))],
    ['getSession throws', (c: Mocked<BindClient>) => c.getSession.mockRejectedValueOnce(new Error('x'))],
  ])('breadcrumbs a failed refresh when %s', async (_label, arrange) => {
    const { client, reporter, binder } = makeDeps();
    arrange(client);
    await expect(binder.bindAndRefresh(minted, null, 'launch')).resolves.toBe('done');
    await flush();
    expect(reporter.breadcrumb).toHaveBeenCalledWith('bind-session refresh failed', { site: 'launch' }, 'warning');
  });
});
