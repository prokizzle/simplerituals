/**
 * Which step of an account link or switch failed. The linking layer throws
 * AccountLinkError so the sign-in UI can report where it broke (SIM-218),
 * without the report ever carrying the provider's error object.
 */
export type LinkStage =
  | 'link'
  | 'conflict-credential'
  | 'destination-sign-in'
  | 'pending-journal'
  | 'source-snapshot'
  | 'source-delete'
  | 'adopt-session'
  | 'merge';

/** Yes/no diagnostics only — never tokens, emails or uids. */
export type LinkFacts = Readonly<Record<string, boolean>>;

// auth/…, ERR_…, permission-denied, sr/spent-credential, sr/pending-migration. An email, a sentence or
// a token is not a code, so it is reported as 'unknown' instead.
const CODE_SHAPE = /^[\w./-]{1,64}$/;

/** The error's code when it has a code's shape, else 'unknown'. */
export function safeErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' && CODE_SHAPE.test(code) ? code : 'unknown';
}

/**
 * Holds only sanitized values. Once a link asks for the IdP credential, a
 * Firebase auth error's `customData` carries the Apple identity token, a
 * pendingToken and the account email, so the cause itself is dropped here.
 */
export class AccountLinkError extends Error {
  readonly stage: LinkStage;
  readonly providerId: string;
  readonly code: string;
  readonly facts: LinkFacts;

  constructor(stage: LinkStage, providerId: string, cause: unknown, facts: LinkFacts = {}) {
    const code = safeErrorCode(cause);
    super(`Account link failed at ${stage}: ${code}`);
    this.name = 'AccountLinkError';
    this.stage = stage;
    this.providerId = providerId;
    this.code = code;
    this.facts = facts;
  }

  /** The same failure with more facts, as a new error. */
  withFacts(extra: LinkFacts): AccountLinkError {
    return new AccountLinkError(this.stage, this.providerId, this, { ...this.facts, ...extra });
  }
}
