import {
  GoogleAuthProvider,
  OAuthCredential,
  OAuthProvider,
  type AuthCredential,
  type AuthError,
} from 'firebase/auth';
import type { LinkFacts } from '../backend/accountLinkError';

type RequestBuilder = { buildRequest?: () => Record<string, unknown> };
type CredentialJson = { nonce?: string; pendingToken?: string | null };
type TokenResponse = { providerId?: unknown; pendingToken?: unknown };

/**
 * Ask the link to return the IdP credential if the account is already taken.
 *
 * @firebase/auth 12 never sets `returnIdpCredential` when it links an
 * OAuthCredential (the v8 SDK and the native iOS SDK always do). Without it a
 * FEDERATED_USER_ID_ALREADY_LINKED reply is a bare 400, credentialFromError()
 * returns null, and the only credential left is the Apple token the link just
 * spent. With it the reply carries a pendingToken that signs in to the existing
 * account without presenting that token again (SIM-218, ADR 029).
 *
 * `buildRequest` is private SDK API, so this derives a credential for the one
 * link request rather than patching the SDK. accountLinking.sdk.test.ts drives
 * the real SDK: an upgrade that renames or bypasses the method fails CI instead
 * of silently dropping the flag.
 */
export function withIdpCredentialOnConflict(credential: AuthCredential): {
  credential: AuthCredential;
  requested: boolean;
} {
  const build = (credential as unknown as RequestBuilder).buildRequest;
  if (typeof build !== 'function') return { credential, requested: false };
  const requesting = Object.create(credential) as AuthCredential;
  Object.defineProperty(requesting, 'buildRequest', {
    value: () => ({ ...build.call(credential), returnIdpCredential: true }),
  });
  return { credential: requesting, requested: true };
}

const json = (credential: AuthCredential) => credential.toJSON() as CredentialJson;

function tokenResponse(error: AuthError): TokenResponse | undefined {
  return (error.customData as { _tokenResponse?: TokenResponse } | undefined)?._tokenResponse;
}

// credentialFromError() drops a reply that has a pendingToken but no IdP token
// (OAuthCredential._fromParams needs one of them); the pendingToken alone is enough.
function pendingTokenCredential(error: AuthError): AuthCredential | null {
  const response = tokenResponse(error);
  if (typeof response?.pendingToken !== 'string' || typeof response.providerId !== 'string') return null;
  return OAuthCredential.fromJSON({
    providerId: response.providerId,
    signInMethod: response.providerId,
    pendingToken: response.pendingToken,
  });
}

/**
 * The credential that can sign in to the account a link collided with, or null.
 *
 * A nonce-bound token (Apple) is single-use and the failed link spent it —
 * Firebase answers a second use with MISSING_OR_INVALID_NONCE "Duplicate
 * credential received" — so only the conflict's pendingToken can switch. A token
 * without a nonce (Google) stays valid until it expires, so the original works.
 * Never returns a spent token.
 */
export function pickSwitchCredential(
  error: AuthError,
  linkCredential: AuthCredential,
): AuthCredential | null {
  const carried = OAuthProvider.credentialFromError(error)
    ?? GoogleAuthProvider.credentialFromError(error)
    ?? pendingTokenCredential(error);
  if (carried && json(carried).pendingToken) return carried;
  if (json(linkCredential).nonce) return null;
  return carried ?? linkCredential;
}

/** What the conflict reply carried — booleans only, for the failure report. */
export function conflictFacts(error: AuthError, requested: boolean): LinkFacts {
  return {
    idpCredentialRequested: requested,
    hasPendingToken: typeof tokenResponse(error)?.pendingToken === 'string',
  };
}
