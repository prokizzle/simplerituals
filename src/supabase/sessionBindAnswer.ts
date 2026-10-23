import type { BindEvidence, BindOutcome, BindReporter, BindSite, ReportData } from './sessionBindTypes';

/**
 * How the session bind reads bind-session's answers and reports them (SIM-236): status and code
 * classification, the failure report, and the guarded reporter. Split from sessionBind.ts, which
 * owns the request, its retry and the refresh (decision 019's 200-line rule). See sessionBind.ts
 * for the failure policy these implement.
 */

export const FLOW = 'bindSession';

/** The error codes bind-session can answer with. Anything else is reported as 'other'. */
export const KNOWN_CODES = new Set([
  'conflict',
  'not_authenticated',
  'session_gone',
  'invalid_body',
  'method_not_allowed',
  'not_anonymous',
  'identity_mismatch',
  'replayed',
  'session_older_than_token',
  'token_invalid',
  'token_expired',
  'token_too_old',
  'token_wrong_issuer',
  'token_wrong_audience',
  'token_wrong_azp',
  'nonce_mismatch',
  'app_mismatch',
  'internal',
  'server_misconfigured',
  'auth_unavailable',
  'provider_keys_unavailable',
]);

export const TRANSPORT_FAILURES = new Set(['FunctionsFetchError', 'FunctionsRelayError']);

export const CONTRACT_BUG_STATUSES = new Set([400, 405]);

export const HTTP_CONFLICT = 409;

export const HTTP_NOT_FOUND = 404;

export const HTTP_UNAUTHORIZED = 401;

export const HTTP_FORBIDDEN = 403;

export const HTTP_SERVER_ERROR = 500;

export type Outage = { kind: 'http'; status: number; code: string } | { kind: 'transport'; failure: string };

export type Answer = { kind: 'ok' } | Outage;

export function settleHttp(
  report: BindReporter,
  answer: { status: number; code: string },
  evidence: BindEvidence | null,
  site: BindSite,
): BindOutcome {
  const { status, code } = answer;
  if (status === HTTP_CONFLICT) {
    // Another app claimed this session first. Settled: a retry or refresh cannot change it.
    report.breadcrumb('bind-session conflict', { site, status, code }, 'warning');
    return 'done';
  }
  if (status === HTTP_NOT_FOUND) {
    report.breadcrumb('bind-session absent', { site, status }, 'info');
    return 'absent';
  }
  if (status === HTTP_UNAUTHORIZED || (status === HTTP_FORBIDDEN && code === 'not_anonymous')) {
    report.breadcrumb('bind-session skipped', { site, status, code }, 'info');
    return 'skipped';
  }
  report.message('bind-session refused', CONTRACT_BUG_STATUSES.has(status) ? 'error' : 'warning', {
    flow: FLOW,
    site,
    provider: providerTag(evidence),
    status: String(status),
    code,
  });
  return 'refused';
}

export function reportFailure(
  report: BindReporter,
  site: BindSite,
  evidence: BindEvidence | null,
  detail: Record<string, string>,
): BindOutcome {
  report.exception('bind-session failed', { flow: FLOW, site, provider: providerTag(evidence), ...detail });
  return 'failed';
}

export function isOutage(answer: Answer): answer is Outage {
  return answer.kind === 'transport' || (answer.kind === 'http' && answer.status >= HTTP_SERVER_ERROR);
}

export function outageData(outage: Outage): ReportData {
  return outage.kind === 'http' ? { status: outage.status, code: outage.code } : { failure: outage.failure };
}

export function outageTags(outage: Outage): Record<string, string> {
  return outage.kind === 'http' ? { status: String(outage.status), code: outage.code } : { failure: outage.failure };
}

/** A transport failure goes under `last_failure` so it cannot overwrite `failure: 'timeout'`. */
export function timeoutTags(lastOutage: Outage | undefined): Record<string, string> {
  if (!lastOutage) return { failure: 'timeout' };
  return lastOutage.kind === 'http'
    ? { failure: 'timeout', status: String(lastOutage.status), code: lastOutage.code }
    : { failure: 'timeout', last_failure: lastOutage.failure };
}

/** Resolves after `ms`, or as soon as `signal` aborts, whichever is first. */
export function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/** A FunctionsHttpError's status and code, or the kind of transport failure. Duck-typed. */
export async function answerFrom(error: unknown): Promise<Answer> {
  const context = error instanceof Error && error.name === 'FunctionsHttpError'
    ? (error as Error & { context?: { status?: unknown; json?: () => Promise<unknown> } }).context
    : undefined;
  if (typeof context?.status === 'number') {
    return { kind: 'http', status: context.status, code: await errorCode(context) };
  }
  const name = error instanceof Error ? error.name : '';
  return { kind: 'transport', failure: TRANSPORT_FAILURES.has(name) ? name : 'other' };
}

/** The `error` field of the function's JSON body, from a fixed vocabulary; never echoed raw. */
export async function errorCode(response: { json?: () => Promise<unknown> }): Promise<string> {
  let body: unknown;
  try {
    body = await response.json?.();
  } catch {
    return 'unreadable';
  }
  const code = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  return typeof code === 'string' && KNOWN_CODES.has(code) ? code : 'other';
}

export function providerTag(evidence: BindEvidence | null): string {
  return evidence?.provider ?? 'none';
}

/** A reporter whose calls cannot throw: a failing Sentry must not fail a bind or a sign-in. */
export function safeReporter(reporter: BindReporter): BindReporter {
  const guard = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A): void => {
    try {
      fn(...args);
    } catch {
      // Reporting is best effort; there is nowhere further to report to.
    }
  };
  return {
    breadcrumb: guard(reporter.breadcrumb.bind(reporter)),
    message: guard(reporter.message.bind(reporter)),
    exception: guard(reporter.exception.bind(reporter)),
  };
}
