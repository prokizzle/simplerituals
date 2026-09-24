import {
  OAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  type AuthCredential,
  type AuthError,
} from 'firebase/auth';
import { AccountLinkError } from '../backend/accountLinkError';
import { switchToExistingAccount } from './accountSwitch';
import { auth } from './config';
import { conflictFacts, pickSwitchCredential, withIdpCredentialOnConflict } from './linkCredential';

export type LinkOutcome =
  | { status: 'linked'; uid: string } // anonymous account upgraded in place
  | { status: 'switched'; uid: string }; // credential belonged to an existing account

/** Build a Firebase credential from an Apple identity token + raw nonce. */
export function appleCredential(identityToken: string, rawNonce: string): AuthCredential {
  return new OAuthProvider('apple.com').credential({ idToken: identityToken, rawNonce });
}

/** Build a Firebase credential from a Google ID token. */
export function googleCredential(idToken: string): AuthCredential {
  return GoogleAuthProvider.credential(idToken);
}

// Only switch for the SAME credential. 'email-already-in-use' can mean a
// different provider owns that email, where signing in would throw
// account-exists-with-different-credential — let it propagate to the caller.
const ALREADY_IN_USE = new Set(['auth/credential-already-in-use']);

// A collision whose reply carried nothing that can sign in: the link spent a
// nonce-bound token and no pendingToken came back, so nothing is retried or deleted.
const SPENT_CREDENTIAL = { code: 'sr/spent-credential' };

/**
 * Upgrade the current anonymous user to a recoverable account by linking an
 * OAuth credential. If that credential already belongs to another account,
 * sign into it instead ('switched') and fold the anonymous library into it.
 * Failures surface as AccountLinkError, naming the stage that failed.
 */
export async function linkAccount(credential: AuthCredential): Promise<LinkOutcome> {
  const primary = auth;
  const current = primary?.currentUser;
  if (!primary || !current) throw new Error('No authenticated user to link');
  const link = withIdpCredentialOnConflict(credential);
  try {
    const { user } = await linkWithCredential(current, link.credential);
    return { status: 'linked', uid: user.uid };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (!code || !ALREADY_IN_USE.has(code)) {
      throw new AccountLinkError('link', credential.providerId, e);
    }
    const facts = conflictFacts(e as AuthError, link.requested);
    const next = pickSwitchCredential(e as AuthError, credential);
    if (!next) {
      throw new AccountLinkError('conflict-credential', credential.providerId, SPENT_CREDENTIAL, facts);
    }
    return switchToExistingAccount(next, current.uid, primary, facts);
  }
}
