import { describe, it, expect } from 'vitest';
import { AccountLinkError, safeErrorCode } from './accountLinkError';

describe('safeErrorCode', () => {
  it.each([
    'auth/credential-already-in-use',
    'auth/missing-or-invalid-nonce',
    'ERR_REQUEST_CANCELED',
    'permission-denied',
    'sr/spent-credential',
  ])('keeps the code %s', (code) => {
    expect(safeErrorCode({ code })).toBe(code);
  });

  it.each([
    ['no error', undefined],
    ['null', null],
    ['a bare string', 'auth/network-request-failed'],
    ['no code', new Error('boom')],
    ['a non-string code', { code: 400 }],
    ['an email', { code: 'someone@privaterelay.appleid.com' }],
    ['a sentence', { code: 'the nonce was invalid' }],
    ['something token-length', { code: 'x'.repeat(65) }],
  ])('reports %s as unknown', (_label, error) => {
    expect(safeErrorCode(error)).toBe('unknown');
  });
});

describe('AccountLinkError', () => {
  it('keeps the stage, provider, sanitized code and facts, and nothing else of the cause', () => {
    const cause = { code: 'auth/invalid-credential', customData: { email: 'someone@privaterelay.appleid.com' } };
    const error = new AccountLinkError('destination-sign-in', 'apple.com', cause, { hasPendingToken: true });

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AccountLinkError);
    expect(error.name).toBe('AccountLinkError');
    expect(error.message).toBe('Account link failed at destination-sign-in: auth/invalid-credential');
    expect(error).toMatchObject({
      stage: 'destination-sign-in', providerId: 'apple.com', code: 'auth/invalid-credential', facts: { hasPendingToken: true },
    });
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify({ ...error, message: error.message })).not.toContain('privaterelay');
  });

  it('adds facts on a new error and leaves the original as it was', () => {
    const original = new AccountLinkError('source-delete', 'apple.com', { code: 'unavailable' }, { hasPendingToken: true });
    const withRestore = original.withFacts({ restoreFailed: true });

    expect(withRestore).not.toBe(original);
    expect(withRestore).toMatchObject({
      stage: 'source-delete', providerId: 'apple.com', code: 'unavailable',
      facts: { hasPendingToken: true, restoreFailed: true },
    });
    expect(original.facts).toEqual({ hasPendingToken: true });
  });
});
