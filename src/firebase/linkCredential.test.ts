import { describe, it, expect } from 'vitest';
import {
  GoogleAuthProvider,
  OAuthCredential,
  OAuthProvider,
  type AuthCredential,
  type AuthError,
} from 'firebase/auth';
import { conflictFacts, pickSwitchCredential, withIdpCredentialOnConflict } from './linkCredential';

type Built = { buildRequest: () => Record<string, unknown> };
const apple = () => new OAuthProvider('apple.com').credential({ idToken: 'apple-token', rawNonce: 'raw-nonce' });
const json = (credential: AuthCredential | null) => credential?.toJSON() as Record<string, unknown>;
const conflict = (tokenResponse: Record<string, unknown>) =>
  ({ code: 'auth/credential-already-in-use', customData: { _tokenResponse: tokenResponse } }) as unknown as AuthError;

describe('withIdpCredentialOnConflict', () => {
  it('adds returnIdpCredential to the link request and leaves the original credential alone', () => {
    const original = apple();
    const { credential, requested } = withIdpCredentialOnConflict(original);

    expect(requested).toBe(true);
    expect((credential as unknown as Built).buildRequest()).toMatchObject({
      returnIdpCredential: true,
      returnSecureToken: true,
      postBody: expect.stringContaining('nonce=raw-nonce'),
    });
    expect((original as unknown as Built).buildRequest()).not.toHaveProperty('returnIdpCredential');
    expect(credential.providerId).toBe('apple.com');
    expect(credential).toBeInstanceOf(OAuthCredential);
    expect(json(credential)).toEqual(json(original));
  });

  it('passes a credential through unchanged when the SDK has no request builder to extend', () => {
    const bare = { providerId: 'apple.com', signInMethod: 'apple.com', toJSON: () => ({}) } as unknown as AuthCredential;
    expect(withIdpCredentialOnConflict(bare)).toEqual({ credential: bare, requested: false });
  });
});

describe('pickSwitchCredential', () => {
  it('prefers the pendingToken the conflict reply carried, without the spent nonce', () => {
    const picked = pickSwitchCredential(
      conflict({ providerId: 'apple.com', oauthIdToken: 'apple-token', pendingToken: 'pending' }),
      apple(),
    );
    expect(json(picked)).toMatchObject({ providerId: 'apple.com', pendingToken: 'pending' });
    expect(json(picked).nonce).toBeUndefined();
    expect((picked as unknown as Built).buildRequest()).toEqual({
      requestUri: 'http://localhost', returnSecureToken: true, pendingToken: 'pending',
    });
  });

  it('rebuilds a pendingToken-only reply that credentialFromError drops', () => {
    const reply = conflict({ providerId: 'apple.com', pendingToken: 'pending-only' });
    expect(OAuthProvider.credentialFromError(reply)).toBeNull();
    expect(json(pickSwitchCredential(reply, apple())))
      .toMatchObject({ providerId: 'apple.com', signInMethod: 'apple.com', pendingToken: 'pending-only' });
  });

  it('never hands back a nonce-bound Apple token the link already spent', () => {
    expect(pickSwitchCredential(conflict({ error: { message: 'FEDERATED_USER_ID_ALREADY_LINKED' } }), apple())).toBeNull();
    expect(pickSwitchCredential(conflict({ providerId: 'apple.com', oauthIdToken: 'apple-token' }), apple())).toBeNull();
    expect(pickSwitchCredential({ code: 'auth/credential-already-in-use' } as AuthError, apple())).toBeNull();
  });

  it('switches with a Google credential the reply carried', () => {
    const picked = pickSwitchCredential(
      conflict({ providerId: 'google.com', oauthIdToken: 'fresh-google-token' }),
      GoogleAuthProvider.credential('google-token'),
    );
    expect(json(picked)).toMatchObject({ providerId: 'google.com', idToken: 'fresh-google-token' });
  });

  it('falls back to the Google id token itself, which is not nonce-bound', () => {
    const google = GoogleAuthProvider.credential('google-token');
    expect(pickSwitchCredential(conflict({}), google)).toBe(google);
  });
});

describe('conflictFacts', () => {
  it('records only whether the flag was sent and a pendingToken came back', () => {
    expect(conflictFacts(conflict({ pendingToken: 'opaque', email: 'a@b.c' }), true))
      .toEqual({ idpCredentialRequested: true, hasPendingToken: true });
    expect(conflictFacts(conflict({}), false)).toEqual({ idpCredentialRequested: false, hasPendingToken: false });
    expect(conflictFacts({ code: 'auth/credential-already-in-use' } as AuthError, true))
      .toEqual({ idpCredentialRequested: true, hasPendingToken: false });
  });
});
