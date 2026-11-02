import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  alert: vi.fn(),
  signOutAccount: vi.fn(),
  clearLocalAccount: vi.fn(),
  reportHandledError: vi.fn(),
  settle: vi.fn(),
  pendingWrite: false,
  state: {
    uid: 'u1' as string | null,
    isSwitching: false,
    completionOps: [] as { status: string }[],
  },
}));

vi.mock('react-native', () => ({ Alert: { alert: mocks.alert } }));
vi.mock('../../backend/signOut', () => ({ signOutAccount: mocks.signOutAccount }));
vi.mock('../../account/clearLocalAccount', () => ({ clearLocalAccount: mocks.clearLocalAccount }));
vi.mock('../../backend/accountMigrationState', () => ({ settlePendingAccountMigration: mocks.settle }));
vi.mock('../../store/completionWriteQueue', () => ({ hasAnyPendingWrite: () => mocks.pendingWrite }));
vi.mock('../../utils/reportHandledError', () => ({ reportHandledError: mocks.reportHandledError }));
vi.mock('../../store/ritualStore', () => ({
  useRitualStore: { getState: () => mocks.state },
}));

import { useSignOut } from './useSignOut';
import { SIGN_OUT_COPY } from './accountCopy';

/** Press the confirm button in the alert the hook raised last. */
function confirmSignOut() {
  const buttons = mocks.alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === SIGN_OUT_COPY.confirmButton)?.onPress?.();
}

const flush = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });

describe('useSignOut (goodparts-mal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.uid = 'u1';
    mocks.state.isSwitching = false;
    mocks.state.completionOps = [];
    mocks.pendingWrite = false;
    mocks.settle.mockResolvedValue(true);
    mocks.signOutAccount.mockResolvedValue(undefined);
    mocks.clearLocalAccount.mockResolvedValue(undefined);
  });

  it('asks before signing out and does nothing on cancel', () => {
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    expect(mocks.alert).toHaveBeenCalledWith(
      SIGN_OUT_COPY.confirmTitle,
      SIGN_OUT_COPY.confirmMessage,
      expect.arrayContaining([expect.objectContaining({ text: 'Cancel', style: 'cancel' })]),
    );
    expect(mocks.signOutAccount).not.toHaveBeenCalled();
    expect(mocks.clearLocalAccount).not.toHaveBeenCalled();
  });

  it('signs out, then clears this phone and returns to first run', async () => {
    const order: string[] = [];
    mocks.signOutAccount.mockImplementation(async () => { order.push('signOut'); });
    mocks.clearLocalAccount.mockImplementation(async () => { order.push('clearLocal'); });
    const { result } = renderHook(useSignOut);

    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();

    // Sign-out first: if it fails nothing on the phone is lost.
    expect(order).toEqual(['signOut', 'clearLocal']);
    expect(result.current.busy).toBe(false);
  });

  it('never deletes account data', async () => {
    // The hook has no path to the deletion facade at all; sign-out only touches the session
    // and this phone. Asserted through what it calls, so a later change that reaches for
    // deleteAllUserData has to change this test.
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();
    expect(mocks.signOutAccount).toHaveBeenCalledTimes(1);
    expect(mocks.clearLocalAccount).toHaveBeenCalledTimes(1);
  });

  it('keeps everything on the phone when sign-out fails', async () => {
    mocks.signOutAccount.mockRejectedValue(new Error('network'));
    const { result } = renderHook(useSignOut);

    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();

    expect(mocks.clearLocalAccount).not.toHaveBeenCalled();
    expect(mocks.reportHandledError).toHaveBeenCalledWith('Sign-out failed', expect.any(Error));
    expect(mocks.alert).toHaveBeenLastCalledWith(SIGN_OUT_COPY.failedTitle, SIGN_OUT_COPY.failedMessage);
    expect(result.current.busy).toBe(false);
  });

  it('reports a local clean-up failure after the session is already gone', async () => {
    mocks.clearLocalAccount.mockRejectedValue(new Error('storage'));
    const { result } = renderHook(useSignOut);

    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();

    expect(mocks.reportHandledError).toHaveBeenCalledWith('Sign-out local clean-up failed', expect.any(Error));
    expect(result.current.busy).toBe(false);
  });

  it.each([
    ['an account switch is in flight', () => { mocks.state.isSwitching = true; }],
    ['a check-in is still sending', () => { mocks.state.completionOps = [{ status: 'sending' }]; }],
    ['a check-in failed to save', () => { mocks.state.completionOps = [{ status: 'failed' }]; }],
    ['a check-in is late', () => { mocks.state.completionOps = [{ status: 'late' }]; }],
    ['a ritual write is still in flight', () => { mocks.pendingWrite = true; }],
  ])('refuses while %s, since signing out would drop it', (_label, arrange) => {
    arrange();
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    expect(mocks.alert).toHaveBeenCalledWith(SIGN_OUT_COPY.pendingTitle, SIGN_OUT_COPY.pendingMessage);
    expect(mocks.signOutAccount).not.toHaveBeenCalled();
  });

  it('allows sign-out once every check-in is saved', () => {
    mocks.state.completionOps = [{ status: 'done' }];
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    expect(mocks.alert).toHaveBeenCalledWith(
      SIGN_OUT_COPY.confirmTitle, SIGN_OUT_COPY.confirmMessage, expect.any(Array),
    );
  });

  it('settles an unfinished account switch before ending the session', async () => {
    const order: string[] = [];
    mocks.settle.mockImplementation(async () => { order.push('settle'); return true; });
    mocks.signOutAccount.mockImplementation(async () => { order.push('signOut'); });
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();
    expect(mocks.settle).toHaveBeenCalledWith('u1');
    expect(order).toEqual(['settle', 'signOut']);
  });

  it('keeps the session and the phone when an account switch cannot settle', async () => {
    // Its journal may hold the only copy of the rituals being moved (Copilot, Sentry on #1335).
    mocks.settle.mockResolvedValue(false);
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();
    expect(mocks.signOutAccount).not.toHaveBeenCalled();
    expect(mocks.clearLocalAccount).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenLastCalledWith(SIGN_OUT_COPY.pendingTitle, SIGN_OUT_COPY.pendingMessage);
    expect(result.current.busy).toBe(false);
  });

  it('refuses if a write started while the confirm dialog was open', async () => {
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    mocks.pendingWrite = true;
    act(() => confirmSignOut());
    await flush();
    expect(mocks.signOutAccount).not.toHaveBeenCalled();
  });

  it('refuses with no signed-in uid in the store', async () => {
    mocks.state.uid = null;
    const { result } = renderHook(useSignOut);
    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    await flush();
    expect(mocks.settle).not.toHaveBeenCalled();
    expect(mocks.signOutAccount).not.toHaveBeenCalled();
  });

  it('is busy while signing out and ignores a second tap', async () => {
    let finish!: () => void;
    mocks.signOutAccount.mockImplementation(() => new Promise<void>((r) => { finish = r; }));
    const { result } = renderHook(useSignOut);

    act(() => result.current.confirmSignOut());
    act(() => confirmSignOut());
    expect(result.current.busy).toBe(true);
    await flush(); // past the settle step, into the session sign-out
    expect(result.current.busy).toBe(true);

    mocks.alert.mockClear();
    act(() => result.current.confirmSignOut());
    expect(mocks.alert).not.toHaveBeenCalled();

    await act(async () => { finish(); for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
    expect(mocks.signOutAccount).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(false);
  });
});
