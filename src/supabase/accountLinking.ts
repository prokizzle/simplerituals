import type { SignInWithIdTokenCredentials } from '@supabase/supabase-js';
import { supabase } from './config';
import {
  applyPendingMerge,
  emptySnapshot,
  journalPendingMerge,
  snapshot,
} from './accountMerge';
import { reportHandledError } from '../utils/reportHandledError';
import { bindAppSignIn } from './appSessionBind';
import type { BindEvidence } from './sessionBind';
import { trackSignIn } from './signInActivity';

// Supabase account linking (Task 5.1 spike decision). linkIdentity with the
// NATIVE id-token overload upgrades the anon user IN PLACE — preserving the
// auth.users.id (the analog of Firebase linkWithCredential). We keep the SAME
// LinkOutcome shape as src/firebase/accountLinking.ts so call sites are agnostic:
//   linked   = linkIdentity succeeds (same uid, no migration).
//   switched = linkIdentity fails 'identity_already_exists' → sign into the
//              pre-existing account (NEW uid) and run the client-side merge.

export type LinkOutcome =
  | { status: 'linked'; uid: string } // anonymous account upgraded in place
  | { status: 'switched'; uid: string }; // identity belonged to an existing account

// Use the auth-js id-token credential type directly so the linkIdentity /
// signInWithIdToken calls resolve to the NATIVE id-token overloads (which return
// AuthTokenResponse with data.user), not the redirect OAuth overload.
type IdTokenCredentials = SignInWithIdTokenCredentials & { provider: 'apple' | 'google' };

function asSupabaseLinkError(cause: unknown, fallbackMessage: string): Error & {
  code?: string;
  signInStage: 'supabase-link';
} {
  const message = typeof (cause as { message?: unknown } | null | undefined)?.message === 'string'
    ? (cause as { message: string }).message
    : fallbackMessage;
  const error = cause instanceof Error ? cause : new Error(message);
  const code = typeof (cause as { code?: unknown } | null | undefined)?.code === 'string'
    ? { code: (cause as { code: string }).code }
    : {};
  return Object.assign(error, code, { signInStage: 'supabase-link' as const });
}

/** Build the Apple credential — RAW (unhashed) nonce, mirroring the Firebase Apple flow. */
function appleCreds(identityToken: string, rawNonce: string): IdTokenCredentials {
  return { provider: 'apple', token: identityToken, nonce: rawNonce };
}

/** Build the Google credential — omit access_token/nonce (expo tokens carry no at_hash). */
function googleCreds(idToken: string): IdTokenCredentials {
  return { provider: 'google', token: idToken };
}

/**
 * Upgrade the current anonymous user by linking an OIDC id-token identity. If the
 * identity already belongs to another account, snapshot the anon data BEFORE
 * switching (ordering is critical — the anon session is still active), sign into
 * the existing account, fetch its data, merge newest-wins, and upsert as the now-
 * existing user. Non-collision errors propagate.
 */
async function linkWithIdToken(creds: IdTokenCredentials, evidence: BindEvidence): Promise<LinkOutcome> {
  const { data, error } = await supabase.auth.linkIdentity(creds);
  if (!error && data.user) {
    // Bind the linked session to simplerituals (SIM-236). Never throws, never fails the link.
    await bindAppSignIn(data.session, evidence, 'linkIdentity');
    return { status: 'linked', uid: data.user.id };
  }
  if (error?.code !== 'identity_already_exists') {
    throw asSupabaseLinkError(error ?? new Error('Account linking failed'), 'Account linking failed');
  }

  // Snapshot must succeed while the anonymous session is still active. Never
  // switch accounts on an empty fallback for a FAILED read: nothing is merged and
  // nothing is journalled, so the anonymous rituals and completions stay under the
  // abandoned uid with no journal naming them and no launch that will retry — and
  // the link reports success while that data leaves the user's view. Aborting here
  // costs nothing: the anon session is still the live one.
  //
  // A getUser that errors cannot say whether anon data exists, so it counts as a
  // failed attempt too. Having NO anonymous uid is the one case that is not a
  // failure — there is no data to strand, so the switch proceeds on an empty side.
  const { data: anonUser, error: anonUserError } = await supabase.auth.getUser();
  if (anonUserError) throw asSupabaseLinkError(anonUserError, 'Could not read anonymous user before switch');
  const anonUid = anonUser.user?.id;
  if (!anonUid) console.warn('[accountLinking] no anon uid before switch. Nothing to merge');
  const anon = anonUid
    ? await snapshot(anonUid).catch((error) => {
      throw asSupabaseLinkError(error, 'Could not snapshot anonymous data before switch');
    })
    : emptySnapshot();

  const { data: switchedData, error: switchedError } = await supabase.auth.signInWithIdToken(creds);
  if (switchedError || !switchedData.user) {
    throw asSupabaseLinkError(
      switchedError ?? new Error('Sign-in to existing account failed'),
      'Sign-in to existing account failed',
    );
  }
  const newUid = switchedData.user.id;

  // The session IS now the existing account. A failure in the post-switch merge
  // (snapshot/merge/upsert) must NOT report as a failed sign-in — the switch
  // already succeeded. But resolving 'switched' on a swallowed merge error also
  // told the caller the link was complete while the anon rituals and
  // completions stayed under the old uid, unread by anything and with nothing
  // left to retry from: they were simply gone.
  //
  // So journal the anon side against the destination uid FIRST, durably, and
  // let applyPendingMerge clear it only once the merge has landed. ensureAuth
  // replays the journal on the next launch, the same way the Firebase path
  // resumes its MigrationJournal (src/firebase/accountLinking.ts).
  const journalled = await journalPendingMerge({ destinationUid: newUid, anon });
  try {
    await applyPendingMerge(anon, newUid);
  } catch (mergeError) {
    reportHandledError(
      journalled
        ? 'Switched; post-switch merge failed and is journalled for the next launch'
        : 'Switched; post-switch merge failed and could NOT be journalled',
      mergeError,
    );
  }
  // Bind the session the switch minted (SIM-236), once the merge has had its turn: the journal is
  // already durable, and the bind can take up to its timeout. Never throws.
  await bindAppSignIn(switchedData.session, evidence, 'signInWithIdToken');
  return { status: 'switched', uid: newUid };
}

// Each link counts as an active sign-in until it settles, so the launch bind stands aside
// (signInActivity.ts): the link mints and binds its own session.
export function linkApple(identityToken: string, rawNonce: string): Promise<LinkOutcome> {
  return trackSignIn(() => linkWithIdToken(
    appleCreds(identityToken, rawNonce),
    { provider: 'apple', idToken: identityToken, nonce: rawNonce },
  ));
}

export function linkGoogle(idToken: string): Promise<LinkOutcome> {
  return trackSignIn(() => linkWithIdToken(googleCreds(idToken), { provider: 'google', idToken }));
}
