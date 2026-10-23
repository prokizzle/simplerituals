import { describe, it, expect, beforeEach, vi } from 'vitest';

// Style B (vi.hoisted). Mock the supabase auth+data client and the Phase 4 write
// facade so no real client initializes under jsdom and we can assert the
// linked / switched branches and the snapshot-BEFORE-switch ordering.
const { linkIdentity, signInWithIdToken, getUser, from, writeRitual, writeCompletion, storage, bindAppSignIn } = vi.hoisted(() => ({
  bindAppSignIn: vi.fn(),
  linkIdentity: vi.fn(),
  signInWithIdToken: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  writeRitual: vi.fn(),
  writeCompletion: vi.fn(),
  // The pending-merge journal lives in AsyncStorage; the native module has no
  // implementation under jsdom, so it is a spy here and the assertions read it.
  storage: { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn() },
}));

vi.mock('./config', () => ({
  supabase: { auth: { linkIdentity, signInWithIdToken, getUser }, from },
}));
vi.mock('../backend/writes', () => ({ writeRitual, writeCompletion }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
// The session bind (SIM-236) is its own suite's; here only who it is called with, and when.
vi.mock('./appSessionBind', () => ({ bindAppSignIn }));

import { linkApple, linkGoogle } from './accountLinking';
import { isSignInActive } from './signInActivity';

// Thenable select-builder: supabase.from(table).select('*').eq('user_id', uid)
// resolves to { data, error }. Keyed by table so the snapshot reads can return
// distinct rows for 'rituals' vs 'completions'.
function tableData(rowsByTable: Record<string, unknown[]>) {
  return (table: string) => {
    const rows = rowsByTable[table] ?? [];
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = () => b;
    b.then = (res: (v: unknown) => void) => res({ data: rows, error: null });
    return b;
  };
}

const ritualRow = (id: string, time_of_day = 'morning') => ({
  id,
  user_id: 'u',
  title: id,
  subtitle: '',
  display_time: '',
  tier: 'must',
  time_of_day,
  position: 0,
  list_id: `default-${time_of_day}`,
});

const completionRow = (date_id: string, time_of_day: string, completed_ids: string[], updated_at: string) => ({
  user_id: 'u',
  date_id,
  time_of_day,
  completed_ids,
  updated_at,
});

beforeEach(() => {
  bindAppSignIn.mockReset().mockResolvedValue('done');
  linkIdentity.mockReset();
  signInWithIdToken.mockReset();
  getUser.mockReset();
  from.mockReset();
  writeRitual.mockReset();
  writeCompletion.mockReset();
  storage.setItem.mockReset().mockResolvedValue(undefined);
  storage.getItem.mockReset().mockResolvedValue(null);
  storage.removeItem.mockReset().mockResolvedValue(undefined);
});

const journalled = () => {
  const call = storage.setItem.mock.calls.at(-1);
  return call ? JSON.parse(call[1] as string) : null;
};

describe('linkApple / linkGoogle linked happy path', () => {
  it('linkApple passes RAW nonce and returns linked with the preserved uid', async () => {
    linkIdentity.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    const outcome = await linkApple('apple-tok', 'raw-nonce');
    expect(linkIdentity).toHaveBeenCalledWith({ provider: 'apple', token: 'apple-tok', nonce: 'raw-nonce' });
    expect(outcome).toEqual({ status: 'linked', uid: 'anon-uid' });
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it('linkGoogle omits nonce/access_token and returns linked', async () => {
    linkIdentity.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    const outcome = await linkGoogle('g-tok');
    expect(linkIdentity).toHaveBeenCalledWith({ provider: 'google', token: 'g-tok' });
    expect(outcome).toEqual({ status: 'linked', uid: 'anon-uid' });
  });
});

describe('linkGoogle switched collision merge', () => {
  it('snapshots anon data BEFORE signInWithIdToken, then merges into the existing account', async () => {
    const callOrder: string[] = [];

    // linkIdentity fails with the collision code; anon session left intact.
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });

    // getUser returns the current (anon) uid for the pre-switch snapshot.
    getUser.mockImplementation(async () => {
      callOrder.push('getUser');
      return { data: { user: { id: 'anon-uid' } }, error: null };
    });

    // from() returns anon rows until we switch, existing rows afterwards.
    let switched = false;
    from.mockImplementation((table: string) => {
      callOrder.push(`from:${table}:${switched ? 'existing' : 'anon'}`);
      const anonRows = {
        rituals: [ritualRow('xa')],
        completions: [completionRow('2026-06-22', 'morning', ['xa'], '2026-06-22T10:00:00Z')],
      };
      const existingRows = {
        rituals: [ritualRow('xe', 'evening')],
        completions: [completionRow('2026-06-22', 'morning', ['xe'], '2026-06-22T09:00:00Z')],
      };
      return tableData(switched ? existingRows : anonRows)(table);
    });

    signInWithIdToken.mockImplementation(async () => {
      callOrder.push('signInWithIdToken');
      switched = true;
      return { data: { user: { id: 'existing-uid' } }, error: null };
    });

    const outcome = await linkGoogle('g-tok');

    expect(outcome).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'g-tok' });

    // CRITICAL ordering: anon snapshot reads happen BEFORE signInWithIdToken.
    const signInIdx = callOrder.indexOf('signInWithIdToken');
    const anonReadIdx = callOrder.findIndex((c) => c.endsWith(':anon'));
    expect(anonReadIdx).toBeGreaterThanOrEqual(0);
    expect(anonReadIdx).toBeLessThan(signInIdx);
    expect(callOrder.some((c) => c.endsWith(':existing'))).toBe(true);

    // Merge upserted as the now-existing user via the write facade.
    // Rituals union: xa (morning, anon) + xe (evening, existing).
    const ritualWrites = writeRitual.mock.calls.map((c) => c[0].id).sort();
    expect(ritualWrites).toEqual(['xa', 'xe']);
    // Completion newest-wins: anon (10:00) beats existing (09:00) → ['xa'].
    expect(writeCompletion).toHaveBeenCalledTimes(1);
    const [uid, dateId, timeOfDay, completedIds] = writeCompletion.mock.calls[0];
    expect(uid).toBe('existing-uid');
    expect(dateId).toBe('2026-06-22');
    expect(timeOfDay).toBe('morning');
    expect(completedIds).toEqual(['xa']);
  });
});

describe('linkGoogle switched merge preserves ritual order in the same window', () => {
  it('writes existing rituals first (by position asc), then anon-only, with index positions', async () => {
    // C1 regression: existing + anon rituals in the SAME window. Existing rows
    // arrive out of position order (pos 1 then 0) — snapshot must sort by
    // position BEFORE mapping (rowToRitual drops position), and the merge must
    // keep existing-first so upsertMerged's index positions are stable.
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });

    let switched = false;
    from.mockImplementation((table: string) => {
      const anonRows = { rituals: [{ ...ritualRow('xa'), position: 0 }], completions: [] };
      // Existing rows returned OUT of order: 'xe-b' at position 1, 'xe-a' at 0.
      const existingRows = {
        rituals: [
          { ...ritualRow('xe-b'), position: 1 },
          { ...ritualRow('xe-a'), position: 0 },
        ],
        completions: [],
      };
      return tableData(switched ? existingRows : anonRows)(table);
    });
    signInWithIdToken.mockImplementation(async () => {
      switched = true;
      return { data: { user: { id: 'existing-uid' } }, error: null };
    });

    await linkGoogle('g-tok');

    // All three land in 'morning'. Order: existing sorted by position (xe-a@0,
    // xe-b@1), then anon (xa). Index positions reflect that stable order.
    const morningWrites = writeRitual.mock.calls
      .filter((c) => c[1] === 'morning')
      .map((c) => ({ id: c[0].id, position: c[2] }));
    expect(morningWrites).toEqual([
      { id: 'xe-a', position: 0 },
      { id: 'xe-b', position: 1 },
      { id: 'xa', position: 2 },
    ]);
  });
});

describe('linkGoogle post-switch merge failure still reports switched', () => {
  // Reporting 'switched' on a swallowed merge error told the caller the link was
  // complete while the anon rituals stayed under the abandoned uid, with nothing
  // left to retry from. The journal is what a later launch retries from.
  it('journals the anon snapshot against the destination uid when the merge fails', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation((table: string) => tableData({ rituals: [ritualRow('xa')], completions: [] })(table));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });
    writeRitual.mockRejectedValue(new Error('upsert boom'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(linkGoogle('g-tok')).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });

    const pending = journalled();
    expect(pending.destinationUid).toBe('existing-uid');
    expect(pending.anon.rituals.morning.map((r: { id: string }) => r.id)).toEqual(['xa']);
    // The journal survives the failure: nothing cleared it.
    expect(storage.removeItem).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // The journal only exists to cover a failure. A merge that landed must drop
  // it, or the next launch would replay stale anon rows over the live account.
  it('clears the journal once the merge has landed', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation(tableData({ rituals: [], completions: [] }));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });

    await linkGoogle('g-tok');

    expect(storage.setItem).toHaveBeenCalled();
    expect(storage.removeItem).toHaveBeenCalledWith('simplerituals.pendingAccountMerge');
  });

  // A device that cannot write the journal still has a switched session. The
  // link must not fail over it — only the report changes.
  it('still resolves switched when the journal cannot be written', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation(tableData({ rituals: [], completions: [] }));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });
    storage.setItem.mockRejectedValue(new Error('storage full'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(linkGoogle('g-tok')).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('resolves { status: switched } when upsertMerged throws (session already switched)', async () => {
    // I3: after signInWithIdToken the session IS the existing account. If the
    // data merge then fails, the SWITCH still succeeded — reject would make the
    // UI show "Sign-in failed" though the user is signed in. So we swallow the
    // merge error (console.error) and still return 'switched'.
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation((table: string) => tableData({ rituals: [ritualRow('xa')], completions: [] })(table));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });
    // The merge upsert throws (e.g. RLS / network on the write facade).
    writeRitual.mockRejectedValue(new Error('upsert boom'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const outcome = await linkGoogle('g-tok');

    expect(outcome).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('linkGoogle anon snapshot failure', () => {
  it('does not switch accounts when the anonymous snapshot cannot be read', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation((table: string) => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.then = (res: (v: unknown) => void) => res({ data: null, error: new Error('anon read failed') });
      return b;
    });

    await expect(linkGoogle('g-tok')).rejects.toThrow('anon read failed');
    expect(signInWithIdToken).not.toHaveBeenCalled();
    // Nothing merged and nothing journalled — which is exactly why the switch
    // must not happen: there would be no record left to retry the merge from.
    expect(writeRitual).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  // getUser cannot say whether anon data exists when it errors, so that is a
  // failed snapshot attempt too, not a "no anonymous uid" case.
  it('does not switch accounts when getUser errors', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: null }, error: new Error('session unavailable') });
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });

    await expect(linkGoogle('g-tok')).rejects.toThrow('session unavailable');
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  // No anonymous uid at all is the one case that is NOT a failure: there is no
  // anon data to strand, so the switch proceeds on an empty side and the existing
  // account is merged into itself, unharmed.
  it('still switches when there is no anonymous uid to snapshot', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    from.mockImplementation(tableData({ rituals: [ritualRow('xe')], completions: [] }));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' } }, error: null });

    const outcome = await linkGoogle('g-tok');

    expect(outcome).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(writeRitual.mock.calls.map((c) => c[0].id)).toEqual(['xe']);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe('error propagation', () => {
  it('rethrows a non-collision linkIdentity error', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'manual_linking_disabled' } });
    await expect(linkGoogle('g-tok')).rejects.toMatchObject({
      code: 'manual_linking_disabled',
      signInStage: 'supabase-link',
    });
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it('throws when signInWithIdToken errors on the switched branch', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation(tableData({ rituals: [], completions: [] }));
    signInWithIdToken.mockResolvedValue({ data: { user: null }, error: { message: 'nope' } });
    await expect(linkGoogle('g-tok')).rejects.toBeTruthy();
  });

  it('does NOT upsert when the existing-account snapshot read errors (no overwrite)', async () => {
    // I1: a swallowed error on the EXISTING read used to yield an empty snapshot
    // and OVERWRITE the existing account with only anon data. The snapshot must
    // throw on a read error so the merge aborts and NO write runs. The session is
    // already switched, so I3 keeps the outcome 'switched' (the user IS signed in)
    // — but the load-bearing invariant is that the existing account is untouched.
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });

    let switched = false;
    from.mockImplementation(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      // Anon snapshot succeeds WITH data — so if the existing read error were
      // swallowed (the I1 bug), the merge would overwrite the existing account
      // with this anon ritual and writeRitual WOULD fire. The error must throw.
      b.then = (res: (v: unknown) => void) =>
        res(switched ? { data: null, error: { message: 'existing read failed' } } : { data: [ritualRow('xa')], error: null });
      return b;
    });
    signInWithIdToken.mockImplementation(async () => {
      switched = true;
      return { data: { user: { id: 'existing-uid' } }, error: null };
    });

    const outcome = await linkGoogle('g-tok');
    expect(outcome).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(writeRitual).not.toHaveBeenCalled();
    expect(writeCompletion).not.toHaveBeenCalled();
  });
});

describe('session bind after a link or a switch (SIM-236)', () => {
  const linkedSession = { access_token: 'linked-access' };
  const switchedSession = { access_token: 'switched-access' };

  it('binds the linked session with the Apple id_token and its raw nonce, while the sign-in counts as active', async () => {
    let activeDuringBind = false;
    bindAppSignIn.mockImplementation(async () => {
      activeDuringBind = isSignInActive();
      return 'done';
    });
    linkIdentity.mockResolvedValue({ data: { user: { id: 'anon-uid' }, session: linkedSession }, error: null });
    await expect(linkApple('apple-tok', 'raw-nonce')).resolves.toEqual({ status: 'linked', uid: 'anon-uid' });
    expect(bindAppSignIn).toHaveBeenCalledWith(
      linkedSession,
      { provider: 'apple', idToken: 'apple-tok', nonce: 'raw-nonce' },
      'linkIdentity',
    );
    expect(activeDuringBind).toBe(true);
    expect(isSignInActive()).toBe(false);
  });

  it('binds the session the switch minted, after the merge, with the same evidence', async () => {
    const order: string[] = [];
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'identity_already_exists' } });
    getUser.mockResolvedValue({ data: { user: { id: 'anon-uid' } }, error: null });
    from.mockImplementation(tableData({}));
    signInWithIdToken.mockResolvedValue({ data: { user: { id: 'existing-uid' }, session: switchedSession }, error: null });
    storage.removeItem.mockImplementation(async () => {
      order.push('merge-cleared');
    });
    bindAppSignIn.mockImplementation(async () => {
      order.push('bind');
      return 'done';
    });
    await expect(linkApple('apple-tok', 'raw-nonce')).resolves.toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(bindAppSignIn).toHaveBeenCalledWith(
      switchedSession,
      { provider: 'apple', idToken: 'apple-tok', nonce: 'raw-nonce' },
      'signInWithIdToken',
    );
    expect(order).toEqual(['merge-cleared', 'bind']);
  });

  it('hands a Google link its own evidence (the binder skips it: Apple-only)', async () => {
    linkIdentity.mockResolvedValue({ data: { user: { id: 'anon-uid' }, session: linkedSession }, error: null });
    await linkGoogle('g-tok');
    expect(bindAppSignIn).toHaveBeenCalledWith(linkedSession, { provider: 'google', idToken: 'g-tok' }, 'linkIdentity');
  });

  it('never fails a link on the bind outcome', async () => {
    bindAppSignIn.mockResolvedValue('refused');
    linkIdentity.mockResolvedValue({ data: { user: { id: 'anon-uid' }, session: linkedSession }, error: null });
    await expect(linkApple('apple-tok', 'raw-nonce')).resolves.toEqual({ status: 'linked', uid: 'anon-uid' });
  });

  it('binds nothing when the link itself fails, and clears the sign-in activity', async () => {
    linkIdentity.mockResolvedValue({ data: { user: null }, error: { code: 'provider_disabled', message: 'nope' } });
    await expect(linkApple('apple-tok', 'raw-nonce')).rejects.toBeTruthy();
    expect(bindAppSignIn).not.toHaveBeenCalled();
    expect(isSignInActive()).toBe(false);
  });
});
