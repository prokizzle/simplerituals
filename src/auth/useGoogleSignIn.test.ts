import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { state, promptAsync, maybeCompleteAuthSession, linkGoogle } = vi.hoisted(() => ({
  state: { response: null as unknown },
  promptAsync: vi.fn(),
  maybeCompleteAuthSession: vi.fn(),
  linkGoogle: vi.fn(),
}));

vi.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: () => [{}, state.response, promptAsync],
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession }));
vi.mock('../backend/accountLinking', () => ({ linkGoogle }));
vi.mock('./googleConfig', () => ({ googleClientIds: { iosClientId: 'ios-client' } }));

describe('Google auth session', () => {
  beforeEach(() => {
    state.response = null;
    vi.clearAllMocks();
  });

  it('completes redirects and links a successful id-token response once', async () => {
    const { useGoogleSignIn } = await import('./useGoogleSignIn');
    const onResult = vi.fn();
    const onError = vi.fn();
    linkGoogle.mockResolvedValue({ status: 'linked', uid: 'u1' });
    const hook = renderHook(() => useGoogleSignIn(onResult, onError));

    state.response = { type: 'success', params: { id_token: 'google-token' } };
    hook.rerender();

    await waitFor(() => expect(onResult).toHaveBeenCalledOnce());
    hook.rerender();
    expect(maybeCompleteAuthSession).toHaveBeenCalledOnce();
    expect(linkGoogle).toHaveBeenCalledOnce();
    expect(linkGoogle).toHaveBeenCalledWith('google-token');
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports a successful response that has no id token', async () => {
    const { useGoogleSignIn } = await import('./useGoogleSignIn');
    const onError = vi.fn();
    const hook = renderHook(() => useGoogleSignIn(vi.fn(), onError));
    state.response = { type: 'success', params: {} };
    hook.rerender();
    await waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(linkGoogle).not.toHaveBeenCalled();
  });
});
