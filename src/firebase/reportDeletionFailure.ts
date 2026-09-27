import { safeErrorCode } from '../backend/accountLinkError';
import { reportHandledError } from '../utils/reportHandledError';
import type { DeletionStage } from './accountDeletion';

export type DeletionFailureStep = Exclude<DeletionStage, 'failed' | 'succeeded'> | 'unknown';

// Error.name is caller-controlled, so only known runtime/app error classes may survive.
const SAFE_ERROR_TYPES = new Set([
  'Error',
  'FirebaseError',
  'AccountLinkError',
  'AuthPersistenceError',
  'WriteTimeoutError',
]);

// `safeErrorCode` only validates shape. Deletion telemetry additionally needs
// an allowlist because an arbitrary caller-controlled code can contain a UID.
const SAFE_DELETION_CODES = new Set([
  'auth/requires-recent-login',
  'auth/user-token-expired',
  'auth/network-request-failed',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/invalid-user-token',
  'auth/too-many-requests',
  'auth/operation-not-allowed',
  'permission-denied',
  'unauthenticated',
  'unavailable',
  'deadline-exceeded',
  'resource-exhausted',
  'failed-precondition',
  'not-found',
  'aborted',
  'cancelled',
  'internal',
]);

function safeErrorType(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  return SAFE_ERROR_TYPES.has(name) ? name : 'unknown';
}

/**
 * Report a handled account-deletion failure without forwarding the raw error.
 *
 * The delete flow can catch Firebase and provider errors whose attached values
 * include tokens, emails or account identifiers. Only the failing step and
 * sanitized diagnostics leave the device.
 */
export function reportDeletionFailure(step: DeletionFailureStep, error: unknown): void {
  const rawCode = safeErrorCode(error);
  const code = SAFE_DELETION_CODES.has(rawCode) ? rawCode : 'unknown';
  const errorType = safeErrorType(error);
  const detail = code !== 'unknown' ? code : errorType;
  const report = new Error(`Account deletion failed at ${step}: ${detail}`);
  report.name = 'DeletionFailure';
  reportHandledError(
    'Account deletion failed',
    report,
    {
      step,
      code,
      errorType,
    },
    {
      tags: { 'deletion.step': step, 'deletion.code': code },
      fingerprint: ['account-deletion-failed', step, code],
    },
  );
}
