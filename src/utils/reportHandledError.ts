import * as Sentry from '@sentry/react-native';

/**
 * Report a failure the UI has already handled.
 *
 * Every enabled path in this app catches its own errors and rolls back or shows
 * a message, so nothing throws to a boundary — which also meant nothing reached
 * Sentry. `console.error` alone is invisible in a release build, so a launch-day
 * purchase or deletion failure would be unreproducible.
 *
 * The console call is kept deliberately: it is what makes these visible during
 * local development, where no DSN is configured. When `EXPO_PUBLIC_SENTRY_DSN`
 * is unset `Sentry.init` never runs and `captureException` is a no-op, so this
 * is safe to call unconditionally.
 *
 * Pass the caught value as `cause`. A non-Error cause (RN rejects with strings
 * in places) still produces a grouped Sentry event rather than being dropped.
 */
export function reportHandledError(
  message: string,
  cause: unknown,
  context?: Record<string, unknown>,
): void {
  console.error(message, cause);

  const error = cause instanceof Error ? cause : new Error(message);
  Sentry.captureException(error, {
    extra: { message, ...(cause instanceof Error ? {} : { cause }), ...context },
  });
}
