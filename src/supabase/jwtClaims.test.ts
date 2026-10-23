import { describe, it, expect } from 'vitest';
import { fakeAccessToken } from './fakeAccessToken.testutil';
import { accessTokenClaims } from './jwtClaims';

describe('accessTokenClaims', () => {
  it('reads session_id, is_anonymous and app', () => {
    const token = fakeAccessToken({ session_id: 'sid-1', is_anonymous: true, app: 'simplerituals' });
    expect(accessTokenClaims(token)).toEqual({ sessionId: 'sid-1', isAnonymous: true, app: 'simplerituals' });
  });

  it('reads a missing app claim as unbound and anything but true as permanent', () => {
    const token = fakeAccessToken({ session_id: 'sid-2', is_anonymous: 'true' });
    expect(accessTokenClaims(token)).toEqual({ sessionId: 'sid-2', isAnonymous: false, app: null });
  });

  it('reads an empty or non-string session_id and a non-string app as null', () => {
    expect(accessTokenClaims(fakeAccessToken({ session_id: '', app: 7 }))).toEqual({
      sessionId: null,
      isAnonymous: false,
      app: null,
    });
    expect(accessTokenClaims(fakeAccessToken({ session_id: 42 }))?.sessionId).toBeNull();
  });

  it('decodes multi-byte UTF-8 and base64url characters in the payload', () => {
    // '~~~' and '???' force '-' and '_' into the base64url alphabet.
    const token = fakeAccessToken({ session_id: 'sid-ü-~~~???', is_anonymous: true });
    expect(accessTokenClaims(token)?.sessionId).toBe('sid-ü-~~~???');
  });

  it('decodes a payload as long as a real access token', () => {
    const token = fakeAccessToken({ session_id: 'sid-long', is_anonymous: true, padding: 'x'.repeat(2000) });
    expect(accessTokenClaims(token)?.sessionId).toBe('sid-long');
  });

  it.each([
    ['not three segments', 'a.b'],
    ['a payload that is not base64url', 'h.$$$$.s'],
    ['a payload that is not JSON', fakeAccessToken('not json')],
    ['a JSON array payload', fakeAccessToken([1, 2])],
    ['a JSON null payload', fakeAccessToken('null')],
    ['invalid UTF-8', `h.${Buffer.from([0xFF, 0xFE]).toString('base64')}.s`],
  ])('is null for %s', (_label, token) => {
    expect(accessTokenClaims(token)).toBeNull();
  });
});
