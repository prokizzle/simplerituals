import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { AuthCredential } from 'firebase/auth';

const { linkMock, switchMock } = vi.hoisted(() => ({
  linkMock: vi.fn(),
  switchMock: vi.fn(),
}));

// Real credential classes and credentialFromError (pure, no network): only the
// network call is replaced, so the conflict replies below are parsed by the SDK.
vi.mock('firebase/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/auth')>()),
  linkWithCredential: (...args: unknown[]) => linkMock(...args),
}));
vi.mock('./config', () => ({ auth: { currentUser: { uid: 'anon-uid' } } }));
vi.mock('./accountSwitch', () => ({ switchToExistingAccount: switchMock }));

import { appleCredential, googleCredential, linkAccount } from './accountLinking';
import { AccountLinkError } from '../backend/accountLinkError';
import { auth } from './config';

type Built = { buildRequest: () => Record<string, unknown> };
const json = (credential: AuthCredential) => credential.toJSON() as Record<string, unknown>;

// signInWithIdp's FEDERATED_USER_ID_ALREADY_LINKED reply once the link asks for
// the IdP credential (returnIdpCredential): 200 + errorMessage, the IdP token
// and a pendingToken. The SDK throws it as credential-already-in-use.
function conflict(tokenResponse: Record<string, unknown>) {
  return { code: 'auth/credential-already-in-use', customData: { appName: '[DEFAULT]', _tokenResponse: tokenResponse } };
}
const APPLE_CONFLICT = conflict({
  providerId: 'apple.com',
  oauthIdToken: 'spent-apple-id-token',
  pendingToken: 'pending-token',
  email: 'someone@privaterelay.appleid.com',
  errorMessage: 'FEDERATED_USER_ID_ALREADY_LINKED',
});
// What build 24 got: no flag on the request, so a bare 400 with no credential.
const BARE_CONFLICT = conflict({ error: { code: 400, message: 'FEDERATED_USER_ID_ALREADY_LINKED' } });

const apple = () => appleCredential('apple-token', 'raw-nonce');

describe('credential builders', () => {
  it('appleCredential carries the apple provider, id token and raw nonce', () => {
    expect(json(appleCredential('tok', 'nonce'))).toMatchObject({
      providerId: 'apple.com', idToken: 'tok', nonce: 'nonce', pendingToken: null,
    });
  });

  it('googleCredential carries the google provider and id token', () => {
    expect(json(googleCredential('gtok'))).toMatchObject({ providerId: 'google.com', idToken: 'gtok' });
  });
});

describe('linkAccount', () => {
  beforeEach(() => {
    linkMock.mockReset();
    switchMock.mockReset().mockResolvedValue({ status: 'switched', uid: 'existing-uid' });
    (auth as { currentUser: unknown }).currentUser = { uid: 'anon-uid' };
  });

  it("links in place and returns the upgraded user's uid", async () => {
    linkMock.mockResolvedValue({ user: { uid: 'anon-uid' } });
    expect(await linkAccount(apple())).toEqual({ status: 'linked', uid: 'anon-uid' });
    expect(switchMock).not.toHaveBeenCalled();
  });

  it('asks the link request to return the IdP credential on a conflict', async () => {
    linkMock.mockResolvedValue({ user: { uid: 'anon-uid' } });
    await linkAccount(apple());
    const [user, sent] = linkMock.mock.calls[0] as [unknown, Built];
    expect(user).toBe(auth?.currentUser);
    expect(sent.buildRequest()).toMatchObject({ returnIdpCredential: true, returnSecureToken: true });
    expect(String(sent.buildRequest().postBody)).toContain('id_token=apple-token');
  });

  it('switches to the existing Apple account with the pendingToken, never the spent token', async () => {
    linkMock.mockRejectedValue(APPLE_CONFLICT);
    expect(await linkAccount(apple())).toEqual({ status: 'switched', uid: 'existing-uid' });
    const [credential, sourceUid, primary, facts] = switchMock.mock.calls[0];
    expect(json(credential)).toMatchObject({ providerId: 'apple.com', pendingToken: 'pending-token' });
    expect(json(credential).nonce).toBeUndefined();
    expect(sourceUid).toBe('anon-uid');
    expect(primary).toBe(auth);
    expect(facts).toEqual({ idpCredentialRequested: true, hasPendingToken: true });
  });

  it('keeps a pendingToken the SDK declines to turn into a credential', async () => {
    linkMock.mockRejectedValue(conflict({ providerId: 'apple.com', pendingToken: 'pending-only' }));
    await linkAccount(apple());
    expect(json(switchMock.mock.calls[0][0])).toMatchObject({ providerId: 'apple.com', pendingToken: 'pending-only' });
  });

  // SIM-218: build 24 fell back to the link credential here and re-sent a spent,
  // single-use Apple token; the refusal then cost a delete + restore of the library.
  it('does not re-send a spent Apple token when the conflict carries no pendingToken', async () => {
    linkMock.mockRejectedValue(BARE_CONFLICT);
    const error = await linkAccount(apple()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountLinkError);
    expect(error).toMatchObject({
      stage: 'conflict-credential',
      code: 'sr/spent-credential',
      providerId: 'apple.com',
      facts: { idpCredentialRequested: true, hasPendingToken: false },
    });
    expect(switchMock).not.toHaveBeenCalled();
  });

  it('refuses an Apple conflict that echoes the spent id token without a pendingToken', async () => {
    linkMock.mockRejectedValue(conflict({ providerId: 'apple.com', oauthIdToken: 'spent-apple-id-token' }));
    await expect(linkAccount(apple()))
      .rejects.toMatchObject({ stage: 'conflict-credential', facts: { hasPendingToken: false } });
    expect(switchMock).not.toHaveBeenCalled();
  });

  it('reuses a Google id token, which is not nonce-bound, when the conflict carries none', async () => {
    linkMock.mockRejectedValue(BARE_CONFLICT);
    await linkAccount(googleCredential('google-token'));
    expect(json(switchMock.mock.calls[0][0])).toMatchObject({ providerId: 'google.com', idToken: 'google-token' });
    expect(switchMock.mock.calls[0][3]).toEqual({ idpCredentialRequested: true, hasPendingToken: false });
  });

  it('wraps other link errors with their code and stage, without switching', async () => {
    linkMock.mockRejectedValue({ code: 'auth/network-request-failed' });
    const error = await linkAccount(apple()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountLinkError);
    expect(error).toMatchObject({ code: 'auth/network-request-failed', stage: 'link', providerId: 'apple.com' });
    expect(switchMock).not.toHaveBeenCalled();
  });

  // Once the link asks for the IdP credential, an error's customData can hold the
  // Apple id token, the pendingToken and the email. None of it may travel on.
  it('drops everything but the code from a link error', async () => {
    linkMock.mockRejectedValue({
      code: 'auth/email-already-in-use',
      message: 'Firebase: Error (auth/email-already-in-use).',
      customData: { email: 'someone@privaterelay.appleid.com', _tokenResponse: { oauthIdToken: 'id-token', pendingToken: 'pt' } },
    });
    const error = await linkAccount(apple()).catch((e: unknown) => e);
    const carried = JSON.stringify({ ...(error as object), message: (error as Error).message, stack: (error as Error).stack });
    ['someone@privaterelay.appleid.com', 'id-token', '"pt"'].forEach((secret) => expect(carried).not.toContain(secret));
    expect(error).toMatchObject({ code: 'auth/email-already-in-use', stage: 'link' });
  });

  it('passes a failed switch through with the stage it failed at', async () => {
    linkMock.mockRejectedValue(APPLE_CONFLICT);
    const failure = new AccountLinkError('destination-sign-in', 'apple.com', { code: 'auth/invalid-credential' });
    switchMock.mockRejectedValue(failure);
    await expect(linkAccount(apple())).rejects.toBe(failure);
  });

  it('throws when there is no authenticated user to link', async () => {
    (auth as { currentUser: unknown }).currentUser = null;
    await expect(linkAccount(apple())).rejects.toThrow('No authenticated user to link');
    expect(linkMock).not.toHaveBeenCalled();
  });
});
