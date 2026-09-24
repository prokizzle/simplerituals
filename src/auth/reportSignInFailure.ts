import { AccountLinkError, safeErrorCode } from '../backend/accountLinkError';
import { reportHandledError } from '../utils/reportHandledError';

/**
 * Report a sign-in failure the UI has already handled with an alert (SIM-218:
 * build 24 swallowed these, so the failing Firebase code was never seen).
 *
 * Only the error code, the failing stage, the provider id and yes/no facts leave
 * the device. The caught error itself is never forwarded: a Firebase auth
 * error's customData can carry the Apple identity token, a pendingToken and the
 * account email. `provider` is the stage for anything thrown before the link.
 */
export function reportSignInFailure(error: unknown): void {
  const code = safeErrorCode(error);
  const link = error instanceof AccountLinkError ? error : null;
  const stage = link?.stage ?? 'provider';
  const report = new Error(`Sign-in failed at ${stage}: ${code}`);
  report.name = 'SignInFailure';
  reportHandledError(
    'Sign-in failed',
    report,
    { code, stage, provider: link?.providerId ?? 'unknown', ...link?.facts },
    { tags: { 'signin.stage': stage, 'signin.code': code }, fingerprint: ['sign-in-failed', stage, code] },
  );
}
