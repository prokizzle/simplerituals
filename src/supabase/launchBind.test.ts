import { describe, it, expect, vi, type Mocked } from 'vitest';
import { fakeAccessToken } from './fakeAccessToken.testutil';
import { boundMarkerKey, createLaunchBinder, type LaunchBindDeps } from './launchBind';
import type { BindOutcome } from './sessionBind';

const anonymous = { access_token: fakeAccessToken({ session_id: 'sid-1', is_anonymous: true }) };

function makeDeps(overrides: Partial<LaunchBindDeps> = {}) {
  const markers = new Set<string>();
  const deps: Mocked<LaunchBindDeps> = {
    app: 'simplerituals',
    getSession: vi.fn(async () => anonymous),
    isSignInActive: vi.fn(() => false),
    readMarker: vi.fn(async (key: string) => markers.has(key)),
    writeMarker: vi.fn(async (key: string) => {
      markers.add(key);
    }),
    bind: vi.fn(async (): Promise<BindOutcome> => 'done'),
    breadcrumb: vi.fn(),
    ...overrides,
  } as Mocked<LaunchBindDeps>;
  return { deps, markers, ensureBound: createLaunchBinder(deps) };
}

describe('createLaunchBinder', () => {
  it('binds an unbound anonymous session once and stores its marker', async () => {
    const { deps, markers, ensureBound } = makeDeps();
    await expect(ensureBound()).resolves.toBe('done');
    expect(deps.bind).toHaveBeenCalledWith(anonymous, 'launch');
    expect(markers).toEqual(new Set([boundMarkerKey('simplerituals', 'sid-1')]));
    expect(boundMarkerKey('simplerituals', 'sid-1')).toBe('simplerituals:bound:sid-1');
    await expect(ensureBound()).resolves.toBe('attempted');
    expect(deps.bind).toHaveBeenCalledTimes(1);
  });

  it('binds the session it is handed instead of re-reading', async () => {
    const { deps, ensureBound } = makeDeps();
    const handed = { access_token: fakeAccessToken({ session_id: 'sid-handed', is_anonymous: true }) };
    await expect(ensureBound(handed)).resolves.toBe('done');
    expect(deps.getSession).not.toHaveBeenCalled();
    expect(deps.bind).toHaveBeenCalledWith(handed, 'anonymousSignIn');
  });

  it('skips a session whose marker an earlier launch stored', async () => {
    const { deps, markers } = makeDeps();
    markers.add(boundMarkerKey('simplerituals', 'sid-1'));
    // A fresh binder is a fresh launch: only the stored marker remembers.
    await expect(createLaunchBinder(deps)()).resolves.toBe('marked');
    expect(deps.bind).not.toHaveBeenCalled();
  });

  it.each<BindOutcome>(['absent', 'skipped', 'refused', 'failed'])(
    'stores no marker after %s but still tries only once per launch',
    async (outcome) => {
      const { deps, markers, ensureBound } = makeDeps();
      deps.bind.mockResolvedValue(outcome);
      await expect(ensureBound()).resolves.toBe(outcome);
      expect(markers.size).toBe(0);
      await expect(ensureBound()).resolves.toBe('attempted');
      // The next launch tries again.
      await expect(createLaunchBinder(deps)()).resolves.toBe(outcome);
      expect(deps.bind).toHaveBeenCalledTimes(2);
    },
  );

  it('shares an attempt in flight with a concurrent caller', async () => {
    let finish: (outcome: BindOutcome) => void = () => undefined;
    const { deps, ensureBound } = makeDeps();
    deps.bind.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const first = ensureBound();
    const second = ensureBound();
    await Promise.resolve();
    await Promise.resolve();
    finish('done');
    await expect(first).resolves.toBe('done');
    await expect(second).resolves.toBe('done');
    expect(deps.bind).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a permanent session', { session_id: 'sid-1', is_anonymous: false }],
    ['a session already carrying an app claim', { session_id: 'sid-1', is_anonymous: true, app: 'simplerituals' }],
    ['a session another app claimed', { session_id: 'sid-1', is_anonymous: true, app: 'goodparts' }],
    ['a token without session_id', { is_anonymous: true }],
  ])('leaves %s alone', async (_label, claims) => {
    const { deps, ensureBound } = makeDeps();
    deps.getSession.mockResolvedValueOnce({ access_token: fakeAccessToken(claims) });
    await expect(ensureBound()).resolves.toBe('not-eligible');
    expect(deps.bind).not.toHaveBeenCalled();
  });

  it('leaves an undecodable token alone', async () => {
    const { deps, ensureBound } = makeDeps();
    deps.getSession.mockResolvedValueOnce({ access_token: 'opaque' });
    await expect(ensureBound()).resolves.toBe('not-eligible');
  });

  it('does nothing without a session', async () => {
    const { deps, ensureBound } = makeDeps();
    deps.getSession.mockResolvedValueOnce(null);
    await expect(ensureBound()).resolves.toBe('no-session');
  });

  it('does nothing while a sign-in runs, and gives the session back for a later try', async () => {
    const { deps, ensureBound } = makeDeps();
    deps.isSignInActive.mockReturnValueOnce(true);
    await expect(ensureBound()).resolves.toBe('sign-in-active');
    expect(deps.getSession).not.toHaveBeenCalled();

    // A sign-in that starts while the marker is being read.
    deps.isSignInActive.mockReturnValueOnce(false).mockReturnValueOnce(true);
    await expect(ensureBound()).resolves.toBe('sign-in-active');
    expect(deps.bind).not.toHaveBeenCalled();

    await expect(ensureBound()).resolves.toBe('done');
  });

  it('never throws: a failing session read or bind is a breadcrumb', async () => {
    const { deps, ensureBound } = makeDeps();
    deps.getSession.mockRejectedValueOnce(new Error('storage'));
    await expect(ensureBound()).resolves.toBe('error');
    deps.bind.mockRejectedValueOnce(new Error('boom'));
    await expect(ensureBound()).resolves.toBe('error');
    expect(deps.breadcrumb).toHaveBeenCalledTimes(2);
    expect(deps.breadcrumb).toHaveBeenCalledWith('launch bind failed');
  });

  it('never throws even when the breadcrumb does', async () => {
    const { deps, ensureBound } = makeDeps({
      breadcrumb: vi.fn(() => {
        throw new Error('sentry down');
      }),
    });
    deps.getSession.mockRejectedValueOnce(new Error('storage'));
    await expect(ensureBound()).resolves.toBe('error');
  });
});

describe('createLaunchBinder for Simple Rituals (SIM-236)', () => {
  it('keys its marker by app and session', () => {
    expect(boundMarkerKey('simplerituals', 'sid-1')).toBe('simplerituals:bound:sid-1');
  });

  it('stores no marker after a refusal (a 403), and tries once per launch', async () => {
    const { deps, markers, ensureBound } = makeDeps();
    deps.bind.mockResolvedValue('refused');
    await expect(ensureBound()).resolves.toBe('refused');
    await expect(ensureBound()).resolves.toBe('attempted');
    expect(markers.size).toBe(0);
    expect(deps.bind).toHaveBeenCalledTimes(1);
  });
});
