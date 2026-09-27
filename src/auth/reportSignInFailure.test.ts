import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import * as Sentry from '@sentry/react-native';
import { reportSignInFailure } from './reportSignInFailure';
import { AccountLinkError } from '../backend/accountLinkError';

const SECRETS = ['eyJhbGciOi.apple-identity-token', 'opaque-pending-token', 'someone@privaterelay.appleid.com'];

// Shape of a Firebase auth error once the link asked for the IdP credential.
const firebaseError = Object.assign(new Error('Firebase: Error (auth/email-already-in-use).'), {
  code: 'auth/email-already-in-use',
  customData: {
    email: SECRETS[2],
    _tokenResponse: { oauthIdToken: SECRETS[0], pendingToken: SECRETS[1], email: SECRETS[2] },
  },
});

describe('reportSignInFailure', () => {
  let consoleError: MockInstance<typeof console.error>;

  const captured = () => vi.mocked(Sentry.captureException).mock.calls[0] as [Error, Record<string, unknown>];
  // Everything that leaves the device: the event, its scope, and the console
  // breadcrumb Sentry records from console.error.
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
  afterEach(() => consoleError.mockRestore());

  it('reports a generic pre-link failure as link-precondition, and nothing the error carried', () => {
    reportSignInFailure(firebaseError);

    const [reported, scope] = captured();
    expect(reported).not.toBe(firebaseError);
    expect(reported.name).toBe('SignInFailure');
    expect(reported.message).toBe('Sign-in failed at link-precondition: auth/email-already-in-use');
    expect(scope).toEqual({
      extra: {
        message: 'Sign-in failed',
        code: 'auth/email-already-in-use',
        stage: 'link-precondition',
        provider: 'unknown',
      },
      tags: { 'signin.stage': 'link-precondition', 'signin.code': 'auth/email-already-in-use' },
      fingerprint: ['sign-in-failed', 'link-precondition', 'auth/email-already-in-use'],
    });
    const sent = everythingSent();
    SECRETS.forEach((secret) => expect(sent).not.toContain(secret));
  });

  it('carries an explicit non-Firebase stage for a tagged failure', () => {
    reportSignInFailure(Object.assign(new Error('Manual linking disabled'), {
      code: 'manual_linking_disabled',
      signInStage: 'supabase-link',
    }));

    const [reported, scope] = captured();
    expect(reported.message).toBe('Sign-in failed at supabase-link: manual_linking_disabled');
    expect(scope).toEqual({
      extra: {
        message: 'Sign-in failed',
        code: 'manual_linking_disabled',
        stage: 'supabase-link',
        provider: 'unknown',
      },
      tags: { 'signin.stage': 'supabase-link', 'signin.code': 'manual_linking_disabled' },
      fingerprint: ['sign-in-failed', 'supabase-link', 'manual_linking_disabled'],
    });
  });

  it('carries the stage, provider and facts of a link failure', () => {
    reportSignInFailure(new AccountLinkError('destination-sign-in', 'apple.com', { code: 'auth/invalid-credential' }, {
      idpCredentialRequested: true, hasPendingToken: true,
    }));

    const [reported, scope] = captured();
    expect(reported.message).toBe('Sign-in failed at destination-sign-in: auth/invalid-credential');
    expect(scope).toMatchObject({
      extra: {
        code: 'auth/invalid-credential', stage: 'destination-sign-in', provider: 'apple.com',
        idpCredentialRequested: true, hasPendingToken: true,
      },
      tags: { 'signin.stage': 'destination-sign-in', 'signin.code': 'auth/invalid-credential' },
      fingerprint: ['sign-in-failed', 'destination-sign-in', 'auth/invalid-credential'],
    });
  });

  it('refuses a code that does not look like one', () => {
    reportSignInFailure({ code: 'someone@privaterelay.appleid.com said no' });
    expect(captured()[0].message).toBe('Sign-in failed at link-precondition: unknown');
    expect(everythingSent()).not.toContain('privaterelay');
  });

  it('still reports a failure that is not an object at all', () => {
    reportSignInFailure('Apple sign-in returned no identity token');
    expect(captured()[0].message).toBe('Sign-in failed at link-precondition: unknown');
    expect(everythingSent()).not.toContain('identity token');
  });
});
