import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import * as Sentry from '@sentry/react-native';
import { reportDeletionFailure } from './reportDeletionFailure';

const SECRETS = ['opaque-apple-token', 'someone@privaterelay.appleid.com', 'user-123'];

describe('reportDeletionFailure', () => {
  let consoleError: MockInstance<typeof console.error>;

  const captured = () => vi.mocked(Sentry.captureException).mock.calls[0] as [Error, Record<string, unknown>];
  const everythingSent = () => {
    const [reported, scope] = captured();
    const logged = consoleError.mock.calls.flat().map((value) =>
      value instanceof Error ? `${value.name} ${value.message} ${value.stack}` : JSON.stringify(value));
    return JSON.stringify([reported.message, reported.stack, scope, logged]);
  };

  beforeEach(() => {
    vi.mocked(Sentry.captureException).mockClear();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('reports the failing step and code without forwarding the caught error', () => {
    const error = Object.assign(new Error(`Deletion failed for ${SECRETS[2]} (${SECRETS[1]})`), {
      code: 'auth/requires-recent-login',
      customData: { token: SECRETS[0], email: SECRETS[1] },
    });

    reportDeletionFailure('deleting-auth', error);

    const [reported, scope] = captured();
    expect(reported).not.toBe(error);
    expect(reported.name).toBe('DeletionFailure');
    expect(reported.message).toBe('Account deletion failed at deleting-auth: auth/requires-recent-login');
    expect(scope).toEqual({
      extra: {
        message: 'Account deletion failed',
        step: 'deleting-auth',
        code: 'auth/requires-recent-login',
        errorType: 'Error',
      },
      tags: {
        'deletion.step': 'deleting-auth',
        'deletion.code': 'auth/requires-recent-login',
      },
      fingerprint: ['account-deletion-failed', 'deleting-auth', 'auth/requires-recent-login'],
    });
    const sent = everythingSent();
    SECRETS.forEach((secret) => expect(sent).not.toContain(secret));
  });

  it('falls back to the error type when the error has no code', () => {
    reportDeletionFailure('revoking', new Error('Apple revocation failed (404)'));

    const [reported, scope] = captured();
    expect(reported.message).toBe('Account deletion failed at revoking: Error');
    expect(scope).toEqual({
      extra: {
        message: 'Account deletion failed',
        step: 'revoking',
        code: 'unknown',
        errorType: 'Error',
      },
      tags: {
        'deletion.step': 'revoking',
        'deletion.code': 'unknown',
      },
      fingerprint: ['account-deletion-failed', 'revoking', 'unknown'],
    });
    expect(everythingSent()).not.toContain('Apple revocation failed (404)');
  });

  it('drops a suspicious error message instead of sending it', () => {
    reportDeletionFailure('revoking', new Error(`${SECRETS[1]} said ${SECRETS[0]}`));

    const [reported, scope] = captured();
    expect(reported.message).toBe('Account deletion failed at revoking: Error');
    expect(scope).toEqual({
      extra: {
        message: 'Account deletion failed',
        step: 'revoking',
        code: 'unknown',
        errorType: 'Error',
      },
      tags: {
        'deletion.step': 'revoking',
        'deletion.code': 'unknown',
      },
      fingerprint: ['account-deletion-failed', 'revoking', 'unknown'],
    });
    expect(everythingSent()).not.toContain(SECRETS[1]);
    expect(everythingSent()).not.toContain(SECRETS[0]);
  });

  it('collapses an arbitrary error name to unknown', () => {
    const error = new Error('Do not send this');
    error.name = SECRETS[2];

    reportDeletionFailure('revoking', error);

    const [reported, scope] = captured();
    expect(reported.message).toBe('Account deletion failed at revoking: unknown');
    expect(scope).toEqual({
      extra: {
        message: 'Account deletion failed',
        step: 'revoking',
        code: 'unknown',
        errorType: 'unknown',
      },
      tags: {
        'deletion.step': 'revoking',
        'deletion.code': 'unknown',
      },
      fingerprint: ['account-deletion-failed', 'revoking', 'unknown'],
    });
    expect(everythingSent()).not.toContain(SECRETS[2]);
  });

  it('drops identifier-like provider codes instead of forwarding them', () => {
    reportDeletionFailure('deleting-auth', { code: SECRETS[2] });

    const [reported, scope] = captured();
    expect(reported.message).toBe('Account deletion failed at deleting-auth: unknown');
    expect(scope).toMatchObject({
      extra: { code: 'unknown', errorType: 'unknown' },
      tags: { 'deletion.code': 'unknown' },
      fingerprint: ['account-deletion-failed', 'deleting-auth', 'unknown'],
    });
    expect(everythingSent()).not.toContain(SECRETS[2]);
  });
});
