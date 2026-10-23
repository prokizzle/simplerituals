import { accessTokenClaims } from './jwtClaims';
import type { BindableSession, BindApp, BindOutcome, BindSite } from './sessionBind';

/**
 * Ensure-bound for anonymous Simple Rituals sessions (SIM-236; port of BecomingOne's BOI-24 launchBind,
 * itself GoodParts' sessionBindLaunch, #902). Called after an anonymous sign-in with the minted session, and on launch without one (it
 * then reads the live session), so a session minted before this build, or whose first bind failed,
 * still gets bound. Sign-ins bind their own permanent session; this covers only anonymous ones.
 *
 * Rules, in order:
 *   1. Nothing while a native sign-in runs: it is about to upgrade or replace the session.
 *   2. Only an anonymous session with no app claim. A permanent session can only be bound with the
 *      sign-in's id_token, which is gone by now.
 *   3. At most one attempt per session_id per process, whatever the outcome. A caller arriving
 *      while that attempt is in flight shares it; one arriving after it settled gets 'attempted'.
 *   4. Nothing for a session whose marker is stored (an earlier launch on this install bound it).
 *   5. The marker is stored only after 'done' (200 or 409). A 404 (function absent) stores nothing,
 *      and rule 3 still caps it at one attempt per launch.
 *
 * Never throws.
 */

/** `<app>:bound:<session_id>`, the shape BecomingOne and Shanks use. */
export function boundMarkerKey(app: BindApp, sessionId: string): string {
  return `${app}:bound:${sessionId}`;
}

export interface LaunchBindDeps {
  /** The app the markers are kept for. */
  app: BindApp;
  getSession: () => Promise<BindableSession | null>;
  isSignInActive: () => boolean;
  /** Whether the marker is stored. Expected not to throw; an unreadable store reads as false. */
  readMarker: (key: string) => Promise<boolean>;
  /** Expected not to throw; a failed write is the implementation's to report. */
  writeMarker: (key: string) => Promise<void>;
  /** 'anonymousSignIn' when the caller handed in the session it just minted, else 'launch'. */
  bind: (session: BindableSession, site: LaunchBindSite) => Promise<BindOutcome>;
  breadcrumb: (message: string) => void;
}

export type LaunchBindResult =
  | BindOutcome
  | 'sign-in-active'
  | 'no-session'
  | 'not-eligible'
  | 'attempted'
  | 'marked'
  | 'error';

export type LaunchBindSite = Extract<BindSite, 'launch' | 'anonymousSignIn'>;

export type EnsureBound = (session?: BindableSession | null) => Promise<LaunchBindResult>;

export function createLaunchBinder(deps: LaunchBindDeps): EnsureBound {
  const attempted = new Set<string>();
  /** The attempt in flight per session_id, shared with every caller that arrives meanwhile. */
  const inFlight = new Map<string, Promise<LaunchBindResult>>();

  const breadcrumb = (message: string) => {
    try {
      deps.breadcrumb(message);
    } catch {
      // Reporting is best effort.
    }
  };

  const settle = async (
    session: BindableSession,
    sessionId: string,
    site: LaunchBindSite,
  ): Promise<LaunchBindResult> => {
    const key = boundMarkerKey(deps.app, sessionId);
    if (await deps.readMarker(key)) return 'marked';
    if (deps.isSignInActive()) {
      // Not an attempt: give the session back so a later call this launch can try.
      attempted.delete(sessionId);
      return 'sign-in-active';
    }
    const outcome = await deps.bind(session, site);
    if (outcome === 'done') await deps.writeMarker(key);
    return outcome;
  };

  const attempt = async (
    session: BindableSession,
    sessionId: string,
    site: LaunchBindSite,
  ): Promise<LaunchBindResult> => {
    try {
      return await settle(session, sessionId, site);
    } catch {
      breadcrumb('launch bind failed');
      return 'error';
    } finally {
      inFlight.delete(sessionId);
    }
  };

  const run = async (handed?: BindableSession | null): Promise<LaunchBindResult> => {
    if (deps.isSignInActive()) return 'sign-in-active';
    const session = handed ?? (await deps.getSession());
    if (!session) return 'no-session';
    const claims = accessTokenClaims(session.access_token);
    if (!claims?.isAnonymous || claims.app !== null || claims.sessionId === null) return 'not-eligible';
    const { sessionId } = claims;
    const pending = inFlight.get(sessionId);
    if (pending) return pending;
    if (attempted.has(sessionId)) return 'attempted';
    // Claimed and published before any await, so a concurrent caller shares this attempt.
    attempted.add(sessionId);
    const started = attempt(session, sessionId, handed ? 'anonymousSignIn' : 'launch');
    inFlight.set(sessionId, started);
    return started;
  };

  return async (handed) => {
    try {
      return await run(handed);
    } catch {
      breadcrumb('launch bind failed');
      return 'error';
    }
  };
}
