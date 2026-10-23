/**
 * The session bind's types (SIM-236): the shapes sessionBind.ts, sessionBindAnswer.ts, launchBind.ts
 * and the wiring share. Split from sessionBind.ts to keep each file under the 200-line rule
 * (decision 019); sessionBind.ts re-exports them, so callers import from there.
 */

/** The minimal Session shape the bind reads. supabase-js' Session satisfies it. */
export interface BindableSession {
  access_token: string;
}

export type BindProvider = 'apple' | 'google';

/** The provider id_token of the sign-in that minted the session. Null for an anonymous session. */
export interface BindEvidence {
  provider: BindProvider;
  idToken: string;
  /** The raw nonce the sign-in hashed into an Apple token; omitted when there was none. */
  nonce?: string;
}

export type BindSite = 'anonymousSignIn' | 'linkIdentity' | 'signInWithIdToken' | 'launch';

/** The apps this client binds to; the strings are bind-session's `app` values. */
export type BindApp = 'simplerituals';

/** 'done' (200 or 409) is the only settled outcome, and the only one that owes a refresh. */
export type BindOutcome = 'done' | 'absent' | 'skipped' | 'refused' | 'failed';

export interface BindClient {
  invoke(
    name: string,
    options: { body: Record<string, string>; headers: Record<string, string>; signal: AbortSignal },
  ): Promise<{ error: unknown }>;
  /** The live session, or null. May throw. */
  getSession(): Promise<BindableSession | null>;
  refreshSession(): Promise<{ error: unknown }>;
}

export type ReportData = Record<string, string | number>;

export interface BindReporter {
  breadcrumb(message: string, data: ReportData, level: 'info' | 'warning'): void;
  message(message: string, level: 'warning' | 'error', tags: Record<string, string>): void;
  exception(message: string, tags: Record<string, string>): void;
}

export interface SessionBinderDeps {
  /** The app every request names. */
  app: BindApp;
  client: BindClient;
  reporter: BindReporter;
  isSignInActive: () => boolean;
  timeoutMs?: number;
  retryDelayMs?: number;
}

export interface SessionBinder {
  bindMintedSession(
    session: BindableSession | null | undefined,
    evidence: BindEvidence | null,
    site: BindSite,
  ): Promise<BindOutcome>;
  /** bindMintedSession, then (after 'done') one refresh started without awaiting it. */
  bindAndRefresh(
    session: BindableSession | null | undefined,
    evidence: BindEvidence | null,
    site: BindSite,
  ): Promise<BindOutcome>;
}
