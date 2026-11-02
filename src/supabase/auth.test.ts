import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getSession, signInAnonymously, signOut } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('./config', () => ({ supabase: { auth: { getSession, signInAnonymously, signOut } } }));

import { ensureSupabaseAuth, signOutSupabase } from './auth';

describe('ensureSupabaseAuth', () => {
  beforeEach(() => {
    getSession.mockReset();
    signInAnonymously.mockReset();
  });

  it('returns the existing session uid without signing in', async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: 'u-existing' } } } });
    expect(await ensureSupabaseAuth()).toBe('u-existing');
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it('signs in anonymously when there is no session', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    signInAnonymously.mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null });
    expect(await ensureSupabaseAuth()).toBe('u-new');
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });

  it('shares one in-flight sign-in across concurrent callers', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    signInAnonymously.mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null });
    const [a, b] = await Promise.all([ensureSupabaseAuth(), ensureSupabaseAuth()]);
    expect(a).toBe('u-new');
    expect(b).toBe('u-new');
    expect(signInAnonymously).toHaveBeenCalledOnce(); // not twice
  });

  it('throws when anonymous sign-in errors, propagating the SDK error', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    signInAnonymously.mockResolvedValue({ data: { user: null }, error: { message: 'nope' } });
    await expect(ensureSupabaseAuth()).rejects.toEqual({ message: 'nope' });
  });

  it('does not cache a failed sign-in (resets the in-flight slot on rejection)', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    signInAnonymously
      .mockResolvedValueOnce({ data: { user: null }, error: { message: 'nope' } })
      .mockResolvedValueOnce({ data: { user: { id: 'u-2' } }, error: null });
    await expect(ensureSupabaseAuth()).rejects.toEqual({ message: 'nope' });
    // Second call after the rejection settles must make a fresh attempt, not
    // return a cached rejected promise — guards the .finally() reset.
    expect(await ensureSupabaseAuth()).toBe('u-2');
    expect(signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it('claims the single-flight slot BEFORE the session lookup, not after it', async () => {
    // The regression: `inflight` was only consulted after awaiting getSession(),
    // so a caller whose session read resumed late — after the first sign-in had
    // finished and cleared the slot — started a SECOND anonymous sign-in and
    // split the user's data across two anon accounts. Here the second caller's
    // session read is deliberately the slow one.
    let releaseSlowSession: (() => void) | undefined;
    getSession
      .mockResolvedValueOnce({ data: { session: null } })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseSlowSession = () => resolve({ data: { session: null } });
          }),
      );
    signInAnonymously.mockResolvedValue({ data: { user: { id: 'u-only' } }, error: null });

    const first = ensureSupabaseAuth();
    const second = ensureSupabaseAuth();
    releaseSlowSession?.(); // no-op under the fix: the 2nd lookup never happened
    expect(await first).toBe('u-only');
    expect(await second).toBe('u-only');
    expect(getSession).toHaveBeenCalledOnce();
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });

  it('shares the slot with a caller that arrives during the session lookup', async () => {
    // Both callers join before any sign-in starts, so the shared promise has to
    // cover the lookup itself — not just the sign-in that follows it.
    let releaseSession: (() => void) | undefined;
    getSession.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseSession = () => resolve({ data: { session: { user: { id: 'u-existing' } } } });
        }),
    );
    const both = Promise.all([ensureSupabaseAuth(), ensureSupabaseAuth()]);
    releaseSession?.();
    expect(await both).toEqual(['u-existing', 'u-existing']);
    expect(getSession).toHaveBeenCalledOnce();
    expect(signInAnonymously).not.toHaveBeenCalled();
  });
});

describe('signOutSupabase (goodparts-mal)', () => {
  beforeEach(() => signOut.mockReset());

  it('signs out of the local session', async () => {
    signOut.mockResolvedValue({ error: null });
    await signOutSupabase();
    // Local only: signing out on this phone must not end the user's other devices' sessions.
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('throws the SDK error, so the caller keeps the phone untouched', async () => {
    const err = new Error('nope');
    signOut.mockResolvedValue({ error: err });
    await expect(signOutSupabase()).rejects.toBe(err);
  });
});
