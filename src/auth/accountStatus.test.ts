import { describe, expect, it } from 'vitest';
import { signedInProvider } from './accountStatus';

const user = (isAnonymous: boolean, ...providerIds: string[]) => ({
  isAnonymous,
  providerData: providerIds.map((providerId) => ({ providerId })),
});

describe('signedInProvider (goodparts-mal)', () => {
  it('is null with no user', () => {
    expect(signedInProvider(null)).toBeNull();
    expect(signedInProvider(undefined)).toBeNull();
  });

  it('is null for an anonymous user', () => {
    expect(signedInProvider(user(true))).toBeNull();
  });

  it('names Apple for a user linked with Apple', () => {
    expect(signedInProvider(user(false, 'apple.com'))).toBe('apple');
  });

  it('names Google for a user linked with Google', () => {
    expect(signedInProvider(user(false, 'google.com'))).toBe('google');
  });

  it('prefers Apple when both are linked, matching account deletion', () => {
    expect(signedInProvider(user(false, 'google.com', 'apple.com'))).toBe('apple');
  });

  it('is "other" for a linked user with a provider this app does not offer', () => {
    // Still signed in, so Settings must still offer Sign out rather than hide the account.
    expect(signedInProvider(user(false, 'password'))).toBe('other');
  });
});
