import { accessTokenClaims } from './jwtClaims';
import {
  type Answer,
  type Outage,
  abortableDelay,
  answerFrom,
  isOutage,
  outageData,
  outageTags,
  reportFailure,
  safeReporter,
  settleHttp,
  timeoutTags,
} from './sessionBindAnswer';
import type {
  BindableSession,
  BindApp,
  BindClient,
  BindEvidence,
  BindOutcome,
  BindProvider,
  BindSite,
  BindReporter,
  SessionBinder,
  SessionBinderDeps,
} from './sessionBindTypes';

export type {
  BindableSession,
  BindApp,
  BindClient,
  BindEvidence,
  BindOutcome,
  BindProvider,
  BindReporter,
  BindSite,
  ReportData,
  SessionBinder,
  SessionBinderDeps,
} from './sessionBindTypes';

/**
 * Binds a session that was just minted to Simple Rituals (SIM-236, ADR 022 D12; a port of
 * BecomingOne's BOI-24 sessionBind, itself GoodParts' GOO-855 one, #902). Pure: the app, the
 * Supabase client, Sentry and the sign-in predicate are injected (wiring in appSessionBind.ts), so
 * this module imports neither config.ts, auth.ts nor react-native.
 *
 * Contract (backend/supabase/functions/bind-session/handler.ts and verify.ts):
 *   POST functions/v1/bind-session, Authorization: Bearer <the MINTED session's access token>.
 *   Body: {app} for an anonymous session (asserted evidence), or
 *         {app, provider, id_token, nonce?} after a sign-in. `nonce` is the RAW nonce the sign-in
 *         hashed into an Apple token: Apple tokens carry a nonce claim, and bind-session refuses one
 *         without the raw value that hashes to it (D3). Google's nonce is ignored, so none is sent.
 *   Which tokens can bind (verify.ts reads the app from the token, and refuses one that names
 *   another app as app_mismatch): Apple only, aud com.feelingmindful.simplerituals. Simple Rituals
 *   is Apple-only for binding (GOO-822): bind-session maps no Google client to it, so a Google
 *   link's session is left unbound. A token that could only be refused is never posted: the bind
 *   is skipped with a breadcrumb.
 *
 * The token is the minted session's, passed in, never a re-read of global auth state: a re-read could
 * name whichever account is live by the time this runs.
 *
 * Failure policy. Nothing here throws and nothing fails a sign-in; only status, a fixed-vocabulary
 * error code, the call site and the provider are ever reported. Never a token, an id_token, a nonce,
 * an email or a response body.
 *   200          'done'. bindAndRefresh then starts one refresh so the hook stamps the app claim.
 *   409          the session's first app was another one: settled as 'done', warning breadcrumb.
 *   404          the function is not deployed: breadcrumb, 'absent'. Not an exception.
 *   401, 403 not_anonymous   the session ended or was upgraded since the mint: breadcrumb, 'skipped'.
 *   other 4xx    'refused': a refusal message (error level for 400/405, a contract bug; warning
 *                otherwise, e.g. 403 token_wrong_azp or app_mismatch). No retry: the id_token is
 *                single-use and would be refused as replayed or too old. The launch bind stores no
 *                marker for it, so the next launch tries again.
 *   5xx, network one retry after `retryDelayMs`; then one exception tagged with the last answer.
 *                bind-session answers 503 provider_keys_unavailable / auth_unavailable for outages
 *                that clear on their own, and the id_token was never consumed.
 *   timeout      one exception (with the outage it cut short, if any). The abandoned run goes quiet.
 *
 * The refresh is never awaited and never runs inside an onAuthStateChange callback: auth-js holds
 * its session lock while it awaits subscribers, and both the invoke's token read and refreshSession
 * need that lock. Call bindMintedSession/bindAndRefresh only from sign-in code or the launch path.
 */

export const BIND_SESSION_FUNCTION = 'bind-session';

/** Bound on the POST and its retry. Sign-ins await it, so it stays well under a user's patience. */
export const BIND_TIMEOUT_MS = 10_000;

export const BIND_RETRY_DELAY_MS = 1000;

/** Whether bind-session can accept this provider's token for Simple Rituals (verify.ts): Apple only. */
export function isBindableProvider(provider: BindProvider): boolean {
  return provider === 'apple';
}

/**
 * The sites that ARE the sign-in: their refresh runs although that sign-in still counts as active.
 * Launch and anonymous binds defer to any sign-in, which mints and binds its own session.
 */
const SIGN_IN_SITES: ReadonlySet<BindSite> = new Set(['linkIdentity', 'signInWithIdToken']);

const TIMED_OUT = Symbol('timed out');

/** What every step of a bind reads: the injected client and reporter, and the retry delay. */
interface BindContext {
  readonly app: BindApp;
  readonly client: BindClient;
  readonly report: BindReporter;
  readonly isSignInActive: () => boolean;
  readonly retryDelayMs: number;
}

/**
 * One bind's attempt: the abort signal the deadline fires, and a callback recording the outage
 * being retried, for the deadline's report.
 */
interface BindAttempt {
  readonly signal: AbortSignal;
  readonly onOutage: (outage: Outage) => void;
}

export function createSessionBinder(deps: SessionBinderDeps): SessionBinder {
  const timeoutMs = deps.timeoutMs ?? BIND_TIMEOUT_MS;
  const context: BindContext = {
    app: deps.app,
    client: deps.client,
    report: safeReporter(deps.reporter),
    isSignInActive: deps.isSignInActive,
    retryDelayMs: deps.retryDelayMs ?? BIND_RETRY_DELAY_MS,
  };

  const bindMintedSession: SessionBinder['bindMintedSession'] = async (session, evidence, site) => {
    const { report } = context;
    if (!session?.access_token) {
      report.breadcrumb('bind-session skipped: no session', { site }, 'info');
      return 'skipped';
    }
    if (evidence && !isBindableProvider(evidence.provider)) {
      report.breadcrumb('bind-session skipped: provider not bindable', { site, provider: evidence.provider }, 'info');
      return 'skipped';
    }
    const controller = new AbortController();
    let lastOutage: Outage | undefined;
    const attempt: BindAttempt = {
      signal: controller.signal,
      onOutage: (outage) => {
        lastOutage = outage;
      },
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
    });
    try {
      const run = postAndSettle(context, session.access_token, evidence, site, attempt);
      const result = await Promise.race([run, deadline]);
      if (result !== TIMED_OUT) return result;
      controller.abort();
      return reportFailure(report, site, evidence, timeoutTags(lastOutage));
    } finally {
      clearTimeout(timer);
    }
  };

  const bindAndRefresh: SessionBinder['bindAndRefresh'] = async (session, evidence, site) => {
    const outcome = await bindMintedSession(session, evidence, site);
    if (outcome === 'done' && session) void refreshIfStillLive(context, session, site);
    return outcome;
  };

  return { bindMintedSession, bindAndRefresh };
}

async function postAndSettle(
  context: BindContext,
  accessToken: string,
  evidence: BindEvidence | null,
  site: BindSite,
  attempt: BindAttempt,
): Promise<BindOutcome> {
  const answer = await postWithRetry(context, accessToken, evidence, site, attempt);
  // The deadline already settled and reported this bind; whatever came back is not counted again.
  if (attempt.signal.aborted) return 'failed';
  if (answer.kind === 'ok') return 'done';
  if (isOutage(answer)) return reportFailure(context.report, site, evidence, outageTags(answer));
  return settleHttp(context.report, answer, evidence, site);
}

/** The first answer, or the retry's answer when the first was an outage. Stops at the deadline. */
async function postWithRetry(
  context: BindContext,
  accessToken: string,
  evidence: BindEvidence | null,
  site: BindSite,
  attempt: BindAttempt,
): Promise<Answer> {
  const { signal } = attempt;
  const first = await post(context, accessToken, evidence, signal);
  if (signal.aborted || !isOutage(first)) return first;
  attempt.onOutage(first);
  context.report.breadcrumb('bind-session retry', { site, ...outageData(first) }, 'warning');
  await abortableDelay(context.retryDelayMs, signal);
  if (signal.aborted) return first;
  return post(context, accessToken, evidence, signal);
}

async function post(
  context: BindContext,
  accessToken: string,
  evidence: BindEvidence | null,
  signal: AbortSignal,
): Promise<Answer> {
  try {
    const { error } = await context.client.invoke(BIND_SESSION_FUNCTION, {
      body: requestBody(context.app, evidence),
      headers: { Authorization: `Bearer ${accessToken}` },
      signal,
    });
    return error ? await answerFrom(error) : { kind: 'ok' };
  } catch (err) {
    return answerFrom(err);
  }
}

/** Refresh so the hook stamps the claim, only while the live session is still the minted one. */
async function refreshIfStillLive(context: BindContext, minted: BindableSession, site: BindSite): Promise<void> {
  const { client, report } = context;
  try {
    const live = await client.getSession();
    if (!live || !isSameSession(live, minted)) {
      report.breadcrumb('bind-session refresh skipped: session changed', { site }, 'info');
      return;
    }
    if (!SIGN_IN_SITES.has(site) && signInRuns(context.isSignInActive)) {
      // The sign-in mints and binds its own session; an auto-refresh stamps this one otherwise.
      report.breadcrumb('bind-session refresh skipped: sign-in active', { site }, 'info');
      return;
    }
    const { error } = await client.refreshSession();
    if (error) report.breadcrumb('bind-session refresh failed', { site }, 'warning');
  } catch {
    report.breadcrumb('bind-session refresh failed', { site }, 'warning');
  }
}

function requestBody(app: BindApp, evidence: BindEvidence | null): Record<string, string> {
  if (!evidence) return { app };
  const body: Record<string, string> = { app, provider: evidence.provider, id_token: evidence.idToken };
  return evidence.nonce ? { ...body, nonce: evidence.nonce } : body;
}

function signInRuns(isSignInActive: () => boolean): boolean {
  try {
    return isSignInActive();
  } catch {
    return true;
  }
}

/** Same auth session: by session_id (an auto-refresh rotates the token), else the token itself. */
function isSameSession(a: BindableSession, b: BindableSession): boolean {
  const sessionId = accessTokenClaims(a.access_token)?.sessionId ?? null;
  if (sessionId !== null && sessionId === accessTokenClaims(b.access_token)?.sessionId) return true;
  return a.access_token === b.access_token;
}
