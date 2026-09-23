import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revokeAppleAuthorizationCode } from './appleRevocation';

const fetchMock = vi.fn();

describe('revokeAppleAuthorizationCode', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('sends a fresh Firebase token and Apple authorization code', async () => {
    const user = { getIdToken: vi.fn().mockResolvedValue('firebase-token') };
    fetchMock.mockResolvedValue({ ok: true, status: 204 });

    await revokeAppleAuthorizationCode('apple-code', user as never);

    expect(user.getIdToken).toHaveBeenCalledWith(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://us-central1-goodparts-prod.cloudfunctions.net/simpleRitualsAppleRevoke',
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer firebase-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ authorizationCode: 'apple-code' }),
      },
    );
  });

  it('rejects backend failures so deletion cannot report success', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502 });
    const user = { getIdToken: vi.fn().mockResolvedValue('firebase-token') };

    await expect(revokeAppleAuthorizationCode('apple-code', user as never))
      .rejects.toThrow('Apple revocation failed (502)');
  });

  // The endpoint must follow EXPO_PUBLIC_FB_PROJECT_ID, the same override
  // src/firebase/config.ts uses. Otherwise a dev/staging build would send real
  // Apple authorization codes and ID tokens to the production function.
  it('follows the Firebase project override to a non-prod function', async () => {
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_FB_PROJECT_ID', 'goodparts-staging');
    const { revokeAppleAuthorizationCode: scoped } = await import('./appleRevocation');
    fetchMock.mockResolvedValue({ ok: true, status: 204 });

    await scoped('apple-code', { getIdToken: vi.fn().mockResolvedValue('t') } as never);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://us-central1-goodparts-staging.cloudfunctions.net/simpleRitualsAppleRevoke',
    );
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('defaults to the production project when no override is set', async () => {
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_FB_PROJECT_ID', '');
    const { revokeAppleAuthorizationCode: scoped } = await import('./appleRevocation');
    fetchMock.mockResolvedValue({ ok: true, status: 204 });

    await scoped('apple-code', { getIdToken: vi.fn().mockResolvedValue('t') } as never);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://us-central1-goodparts-prod.cloudfunctions.net/simpleRitualsAppleRevoke',
    );
    vi.unstubAllEnvs();
    vi.resetModules();
  });
});
