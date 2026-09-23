import { beforeEach, describe, expect, it, vi } from 'vitest';

const { reauthenticate, requestApple } = vi.hoisted(() => ({
  reauthenticate: vi.fn(),
  requestApple: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  reauthenticateWithCredential: reauthenticate,
}));
vi.mock('../auth/appleSignIn', () => ({
  requestAppleCredential: requestApple,
}));
vi.mock('./accountLinking', () => ({
  appleCredential: vi.fn(() => ({ providerId: 'apple.com' })),
  googleCredential: vi.fn(() => ({ providerId: 'google.com' })),
}));

import { accountProvider, runAccountDeletion } from './accountDeletion';

const user = (providerId?: string) => ({
  uid: 'u1',
  isAnonymous: !providerId,
  providerData: providerId ? [{ providerId }] : [],
});

function deletionSteps(providerId?: string) {
  return {
    user: user(providerId) as never,
    googleIdToken: providerId === 'google.com' ? 'google-token' : undefined,
    revokeApple: vi.fn().mockResolvedValue(undefined),
    deleteData: vi.fn().mockResolvedValue(undefined),
    deleteAuthUser: vi.fn().mockResolvedValue(undefined),
    clearLocalData: vi.fn().mockResolvedValue(undefined),
    onStage: vi.fn(),
  };
}

describe('account deletion state machine', () => {
  beforeEach(() => {
    reauthenticate.mockReset().mockResolvedValue(undefined);
    requestApple.mockReset().mockResolvedValue({
      identityToken: 'apple-token',
      rawNonce: 'nonce',
      authorizationCode: 'fresh-code',
    });
  });

  it('identifies anonymous, Apple, and Google accounts', () => {
    expect(accountProvider(user() as never)).toBe('anonymous');
    expect(accountProvider(user('apple.com') as never)).toBe('apple');
    expect(accountProvider(user('google.com') as never)).toBe('google');
  });

  it('reauthenticates and revokes Apple before destructive work', async () => {
    const calls: string[] = [];
    const stages: string[] = [];
    await runAccountDeletion({
      user: user('apple.com') as never,
      revokeApple: async (code) => { calls.push(`revoke:${code}`); },
      deleteData: async () => { calls.push('data'); },
      deleteAuthUser: async () => { calls.push('auth'); },
      clearLocalData: async () => { calls.push('local'); },
      onStage: (stage) => { stages.push(stage); },
    });

    expect(reauthenticate).toHaveBeenCalledOnce();
    expect(calls).toEqual(['revoke:fresh-code', 'data', 'auth', 'local']);
    expect(stages).toEqual([
      'reauthenticating',
      'revoking',
      'deleting-data',
      'deleting-auth',
      'clearing-local',
      'succeeded',
    ]);
  });

  it('requires a fresh Google token before deleting anything', async () => {
    const deleteData = vi.fn();
    await expect(runAccountDeletion({
      user: user('google.com') as never,
      deleteData,
      deleteAuthUser: vi.fn(),
      clearLocalData: vi.fn(),
    })).rejects.toThrow('Google reauthentication is required');
    expect(deleteData).not.toHaveBeenCalled();
  });

  it('requires Apple revocation support before requesting credentials', async () => {
    await expect(runAccountDeletion({
      user: user('apple.com') as never,
      deleteData: vi.fn(),
      deleteAuthUser: vi.fn(),
      clearLocalData: vi.fn(),
    })).rejects.toThrow('Apple token revocation is unavailable');
    expect(requestApple).not.toHaveBeenCalled();
    expect(reauthenticate).not.toHaveBeenCalled();
  });

  it('deletes an anonymous user without provider reauthentication', async () => {
    const steps = deletionSteps();
    await runAccountDeletion(steps);
    expect(reauthenticate).not.toHaveBeenCalled();
    expect(steps.revokeApple).not.toHaveBeenCalled();
    expect(steps.deleteData).toHaveBeenCalledWith('u1');
    expect(steps.deleteAuthUser).toHaveBeenCalledOnce();
    expect(steps.clearLocalData).toHaveBeenCalledOnce();
  });

  it('reauthenticates Google with the supplied fresh token', async () => {
    const steps = deletionSteps('google.com');
    await runAccountDeletion(steps);
    expect(reauthenticate).toHaveBeenCalledWith(
      steps.user,
      { providerId: 'google.com' },
    );
    expect(steps.deleteData).toHaveBeenCalledOnce();
  });

  it('preserves all data when provider reauthentication is cancelled', async () => {
    const steps = deletionSteps('apple.com');
    requestApple.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    await expect(runAccountDeletion(steps)).rejects.toMatchObject({
      code: 'ERR_REQUEST_CANCELED',
    });
    expect(steps.revokeApple).not.toHaveBeenCalled();
    expect(steps.deleteData).not.toHaveBeenCalled();
    expect(steps.onStage).toHaveBeenLastCalledWith('failed');
  });

  it('does not revoke or delete when reauthentication fails', async () => {
    const steps = deletionSteps('apple.com');
    reauthenticate.mockRejectedValue(new Error('reauth failed'));
    await expect(runAccountDeletion(steps)).rejects.toThrow('reauth failed');
    expect(steps.revokeApple).not.toHaveBeenCalled();
    expect(steps.deleteData).not.toHaveBeenCalled();
  });

  it('does not delete data when Apple revocation fails', async () => {
    const steps = deletionSteps('apple.com');
    steps.revokeApple.mockRejectedValue(new Error('revoke failed'));
    await expect(runAccountDeletion(steps)).rejects.toThrow('revoke failed');
    expect(steps.deleteData).not.toHaveBeenCalled();
  });

  it('does not delete the auth user when remote data deletion fails', async () => {
    const steps = deletionSteps();
    steps.deleteData.mockRejectedValue(new Error('data failed'));
    await expect(runAccountDeletion(steps)).rejects.toThrow('data failed');
    expect(steps.deleteAuthUser).not.toHaveBeenCalled();
    expect(steps.clearLocalData).not.toHaveBeenCalled();
  });

  it('does not clear local state or report success when auth deletion fails', async () => {
    const steps = deletionSteps();
    steps.deleteAuthUser.mockRejectedValue(new Error('auth failed'));
    await expect(runAccountDeletion(steps)).rejects.toThrow('auth failed');
    expect(steps.clearLocalData).not.toHaveBeenCalled();
    expect(steps.onStage).toHaveBeenLastCalledWith('failed');
    expect(steps.onStage).not.toHaveBeenCalledWith('succeeded');
  });
});
