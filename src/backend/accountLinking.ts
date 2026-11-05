import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';
import { isLinkingEnabled } from '../supabase/linkingConfig';
import { appleCredential, googleCredential, linkAccount } from '../firebase/accountLinking';
import { track } from '../analytics/analytics';

// Account-linking facade. Selects Firebase (default — build the credential, then
// linkAccount) vs Supabase (raw tokens → linkApple/linkGoogle) by the backend
// flag. The same LinkOutcome flows out either way, so call sites are agnostic.
// With the flag OFF the path is byte-identical to today.
//
// The credential-vs-token seam is unified here: the facade takes RAW tokens
// (what both providers already have on hand) and, on the Firebase branch, builds
// the credential internally. So call sites never construct a backend-specific
// credential — they pass the tokens the OAuth flow returned.
export type LinkOutcome =
  | { status: 'linked'; uid: string }
  | { status: 'switched'; uid: string };

// Supabase Manual Linking is a dashboard toggle the client can't read, so the
// Supabase link path self-disables until isLinkingEnabled is set — surfacing a
// sign-in failure (caught by the UI) instead of letting linkIdentity 422.
function assertSupabaseLinkingEnabled(): void {
  if (!isLinkingEnabled) {
    throw new Error('Supabase Manual Linking is disabled (EXPO_PUBLIC_SUPABASE_MANUAL_LINKING)');
  }
}

// async so the self-disable throw surfaces as a rejected promise (the contract
// is Promise<LinkOutcome>), letting the UI's error handler clear busy state.
export async function linkApple(identityToken: string, rawNonce: string): Promise<LinkOutcome> {
  if (useSupabaseBackend) {
    assertSupabaseLinkingEnabled();
    return linked(await (await loadSupabaseBackend()).linkApple(identityToken, rawNonce), 'apple');
  }
  return linked(await linkAccount(appleCredential(identityToken, rawNonce)), 'apple');
}

export async function linkGoogle(idToken: string): Promise<LinkOutcome> {
  if (useSupabaseBackend) {
    assertSupabaseLinkingEnabled();
    return linked(await (await loadSupabaseBackend()).linkGoogle(idToken), 'google');
  }
  return linked(await linkAccount(googleCredential(idToken)), 'google');
}

/**
 * `account_linked` for a sign-in that landed, a restored account included. Only the provider is
 * sent; the install stays anonymous, so nothing ties the account to its events (decision 035).
 */
function linked(outcome: LinkOutcome, provider: 'apple' | 'google'): LinkOutcome {
  track('account_linked', { provider });
  return outcome;
}
