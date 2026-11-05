import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { alert, reportDeletionFailure, runAccountDeletion, track } = vi.hoisted(() => ({
  alert: vi.fn(),
  reportDeletionFailure: vi.fn(),
  runAccountDeletion: vi.fn(),
  track: vi.fn(),
}));
vi.mock('../../analytics/analytics', () => ({ track }));

const mocks = vi.hoisted(() => ({
  deleteAllUserData: vi.fn(),
  deleteAuthUser: vi.fn(),
  // 'google' parks at the reauth sheet instead of deleting; the timeout tests
  // need a provider that runs the deletion straight through.
  provider: 'google' as string,
  providerError: null as Error | null,
}));

vi.mock('react-native', () => ({ Alert: { alert } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { clear: vi.fn() } }));
vi.mock('../../auth/googleConfig', () => ({ isGoogleConfigured: true }));
vi.mock('../../backend/dataReset', () => ({
  deleteAllUserData: mocks.deleteAllUserData,
  deleteAuthUser: mocks.deleteAuthUser,
}));
vi.mock('../../firebase/config', () => ({ auth: { currentUser: { uid: 'user-1' } } }));
vi.mock('../../firebase/accountDeletion', () => ({
  accountProvider: () => {
    if (mocks.providerError) throw mocks.providerError;
    return mocks.provider;
  },
  runAccountDeletion,
}));
vi.mock('../../firebase/reportDeletionFailure', () => ({ reportDeletionFailure }));
vi.mock('../../firebase/appleRevocation', () => ({ revokeAppleAuthorizationCode: vi.fn() }));
vi.mock('../../notifications/scheduler', () => ({ cancelAllReminders: vi.fn() }));
const { notifyAccountReset } = vi.hoisted(() => ({ notifyAccountReset: vi.fn() }));
vi.mock('../../account/accountReset', () => ({ notifyAccountReset }));
vi.mock('../../store/ritualStore', () => ({
  useRitualStore: {
    getState: () => ({ uid: 'user-1' }),
    setState: vi.fn(),
  },
}));

import { useDeleteData } from './useDeleteData';
import { cancelAllReminders } from '../../notifications/scheduler';
import { withReminderLock } from '../../notifications/reminderLock';
import { DELETE_TIMEOUT_MS, WRITE_TIMEOUT_MS, WriteTimeoutError } from '../../store/writeTimeout';

/** Press "Delete" in the confirmation alert the hook raises. */
function confirmDestructive() {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Delete')?.onPress?.();
}

describe('useDeleteData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.provider = 'google';
    mocks.providerError = null;
  });

  // Unconditionally, not at the end of each test body: an assertion that throws
  // would otherwise leave fake timers installed for every test after it.
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ignores stale and duplicate Google deletion callbacks', async () => {
    let finishDeletion!: () => void;
    runAccountDeletion.mockImplementation(
      () => new Promise<void>((resolve) => { finishDeletion = resolve; }),
    );
    const { result } = renderHook(useDeleteData);

    act(() => result.current.continueWithGoogle('stale-token'));
    expect(runAccountDeletion).not.toHaveBeenCalled();

    act(() => result.current.confirmDelete());
    const buttons = alert.mock.calls[0][2] as Array<{ onPress?: () => void }>;
    act(() => buttons[1].onPress?.());
    act(() => {
      result.current.continueWithGoogle('token');
      result.current.continueWithGoogle('token');
    });

    expect(runAccountDeletion).toHaveBeenCalledOnce();
    await act(async () => finishDeletion());
  });

  it('reports a finished deletion, and nothing for one that failed (goodparts-1fnw)', async () => {
    mocks.provider = 'apple';
    runAccountDeletion.mockResolvedValueOnce(undefined);
    const { result } = renderHook(useDeleteData);
    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });
    await vi.waitFor(() => expect(track.mock.calls).toEqual([['account_deleted']]));

    track.mockClear();
    runAccountDeletion.mockRejectedValueOnce(new Error('offline'));
    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });
    await vi.waitFor(() => expect(reportDeletionFailure).toHaveBeenCalled());
    expect(track).not.toHaveBeenCalled();
  });

  it('reports a handled deletion failure with the failing step', async () => {
    mocks.provider = 'apple';
    runAccountDeletion.mockImplementation(async (steps: { onStage?: (stage: string) => void }) => {
      steps.onStage?.('deleting-auth');
      throw new Error('auth/email-already-in-use');
    });

    const { result } = renderHook(useDeleteData);
    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });

    await vi.waitFor(() => expect(reportDeletionFailure).toHaveBeenCalledWith(
      'deleting-auth',
      expect.any(Error),
    ));
  });

  it('reports a Google reauthentication sheet failure as reauthenticating', () => {
    const { result } = renderHook(useDeleteData);
    const error = new Error('google verification failed');

    act(() => { result.current.handleGoogleError(error); });

    expect(reportDeletionFailure).toHaveBeenCalledWith('reauthenticating', error);
    expect(alert).toHaveBeenCalledWith(
      'Verification failed',
      'Could not verify your Google account. Please try again.',
    );
  });

  it('reports an unsupported provider before showing deletion unavailable', () => {
    const error = new Error('This sign-in provider is not supported for account deletion');
    mocks.providerError = error;
    const { result } = renderHook(useDeleteData);

    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });

    expect(reportDeletionFailure).toHaveBeenCalledWith('unknown', error);
    expect(alert).toHaveBeenCalledWith('Deletion unavailable', error.message);
  });

  // SIM-246: clearing local data used to stop there, leaving App on an empty list with no account.
  // The reset signal is what sends it back through onboarding with a fresh anonymous session.
  it.each(['anonymous', 'apple'])('announces an account reset once %s local data is cleared', async (provider) => {
    mocks.provider = provider;
    runAccountDeletion.mockResolvedValue(undefined);
    const { result } = renderHook(useDeleteData);
    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });
    const steps = runAccountDeletion.mock.calls.at(-1)?.[0];
    expect(notifyAccountReset).not.toHaveBeenCalled();
    await steps.clearLocalData();
    expect(notifyAccountReset).toHaveBeenCalledTimes(1);
  });

  // SIM-252: a window switch's recovery reschedule held the reminder lock while deletion
  // cancelled outside it, so the reschedule could land last and leave a deleted account's reminders.
  it('cancels reminders only after an in-flight reminder change, under the reminder lock', async () => {
    mocks.provider = 'apple';
    runAccountDeletion.mockResolvedValue(undefined);
    const { result } = renderHook(useDeleteData);
    act(() => { result.current.confirmDelete(); });
    act(() => { confirmDestructive(); });
    const steps = runAccountDeletion.mock.calls.at(-1)?.[0];
    const order: string[] = [];
    vi.mocked(cancelAllReminders).mockImplementation(async () => { order.push('cancel'); });
    let release!: () => void;
    const change = withReminderLock(() => new Promise<void>((resolve) => { release = resolve; }))
      .then(() => { order.push('reschedule'); });

    const clearing = steps.clearLocalData();
    await Promise.resolve();
    release();
    await Promise.all([change, clearing]);

    expect(order).toEqual(['reschedule', 'cancel']);
  });

  // Deletion is the one durable path that had no deadline. Firestore's RN build
  // keeps writes in memory only, so an offline delete never settles — and the
  // hook sets busy before awaiting, which leaves the Settings row reading
  // "Deleting account…" with onPress undefined and no error, forever.
  describe('deadline on the deletion steps', () => {
    it('rejects a data delete that never settles', async () => {
      vi.useFakeTimers();
      mocks.provider = 'apple';
      mocks.deleteAllUserData.mockReturnValue(new Promise(() => {}));
      runAccountDeletion.mockResolvedValue(undefined);

      const { result } = renderHook(useDeleteData);
      act(() => { result.current.confirmDelete(); });
      act(() => { confirmDestructive(); });

      const steps = runAccountDeletion.mock.calls.at(-1)?.[0];
      const pending = steps.deleteData('user-1');
      const settled = expect(pending).rejects.toBeInstanceOf(WriteTimeoutError);
      await vi.advanceTimersByTimeAsync(DELETE_TIMEOUT_MS + 1);
      await settled;
    });

    it('rejects an auth-user delete that never settles', async () => {
      vi.useFakeTimers();
      mocks.provider = 'apple';
      mocks.deleteAuthUser.mockReturnValue(new Promise(() => {}));
      runAccountDeletion.mockResolvedValue(undefined);

      const { result } = renderHook(useDeleteData);
      act(() => { result.current.confirmDelete(); });
      act(() => { confirmDestructive(); });

      const steps = runAccountDeletion.mock.calls.at(-1)?.[0];
      const pending = steps.deleteAuthUser({ uid: 'user-1' });
      const settled = expect(pending).rejects.toBeInstanceOf(WriteTimeoutError);
      await vi.advanceTimersByTimeAsync(DELETE_TIMEOUT_MS + 1);
      await settled;
    });

    it('allows longer than a single write, since deletion fans out per document', () => {
      // Against the constant rather than a copy of today's value, so changing
      // the write deadline cannot leave this quietly asserting nothing.
      expect(DELETE_TIMEOUT_MS).toBeGreaterThan(WRITE_TIMEOUT_MS);
    });
  });
});
