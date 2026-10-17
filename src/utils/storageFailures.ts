import { reportHandledError } from './reportHandledError';

/** Which local preference failed, and how. Stable: Sentry groups on it. */
export type StorageFailureCode =
  | 'prefs.notificationsEnabled.read'
  | 'prefs.notificationsEnabled.write'
  | 'prefs.enabledWindows.read'
  | 'prefs.enabledWindows.write'
  | 'onboarding.complete.read'
  | 'onboarding.complete.write';

/**
 * Report a local-storage failure the caller has already absorbed with a fallback (SIM-207).
 * These preferences are best effort, so the person never sees the failure, but a device whose
 * storage keeps failing has to be visible somewhere. Only the code is sent, never a stored value.
 */
export function reportStorageFailure(code: StorageFailureCode, cause: unknown): void {
  reportHandledError('Local storage failed', cause, { code }, {
    tags: { storage_code: code },
    fingerprint: ['local-storage', code],
  });
}
