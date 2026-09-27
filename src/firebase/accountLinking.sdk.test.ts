// SIM-218 against the REAL @firebase/auth the app ships. Only the transport is
// faked, through the SDK's own FetchProvider seam, so no request leaves the
// process. The fake plays production Identity Toolkit, including the two things
// the Auth emulator does not model:
// - an Apple id token is single-use: presenting it again is refused with
//   MISSING_OR_INVALID_NONCE "Duplicate credential received";
// - a FEDERATED_USER_ID_ALREADY_LINKED conflict carries the IdP credential, and
//   with it a pendingToken, only when the request asked for it
//   (returnIdpCredential). Without the flag it is a bare 400.
// The server does not know which client it is talking to: the same fake
// reproduces build 24's failure and proves the fix.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInAnonymously, signOut } from 'firebase/auth';
import { FetchProvider } from '@firebase/auth/internal';

const m = vi.hoisted(() => ({
  readSnapshot: vi.fn(),
  saveJournal: vi.fn(),
  deleteData: vi.fn(),
  drainRefreshes: vi.fn(),
  finish: vi.fn(),
  refreshSource: vi.fn(),
  restore: vi.fn(),
  resume: vi.fn(),
  loadJournal: vi.fn(),
}));

vi.mock('./config', async () => {
  const { initializeApp } = await import('firebase/app');
  const { initializeAuth, inMemoryPersistence } = await import('firebase/auth');
  const app = initializeApp(
    { apiKey: 'test-key', projectId: 'demo-sim218', appId: '1:1:web:1', authDomain: 'demo-sim218.firebaseapp.com' },
    'account-linking-sdk-test',
  );
  return { auth: initializeAuth(app, { persistence: inMemoryPersistence }) };
});
vi.mock('./accountMigration', () => ({
  readAccountSnapshot: m.readSnapshot, saveMigrationJournal: m.saveJournal, loadMigrationJournal: m.loadJournal,
}));
vi.mock('./accountMigrationFlow', () => ({
  drainPendingMigrationRefreshes: m.drainRefreshes,
  finishAccountMigration: m.finish,
  refreshPendingMigrationSource: m.refreshSource,
  restoreMigrationSource: m.restore,
  resumePendingAccountMigration: m.resume,
}));
vi.mock('./dataReset', () => ({ deleteAllUserData: m.deleteData }));

import { appleCredential, linkAccount } from './accountLinking';
import { auth } from './config';

type Body = Record<string, unknown>;

const APPLE_ID_TOKEN = 'apple-identity-token';
const RAW_NONCE = 'raw-nonce';
const PENDING_TOKEN = 'opaque-pending-token';
const APPLE_EMAIL = 'someone@privaterelay.appleid.com';

// What production does. The defaults are the premise the fix relies on.
const server = { issuesPendingToken: true, acceptsPendingToken: true };
const presented = new Set<string>();
const requests: { path: string; body: Body }[] = [];
const events: string[] = [];
let replays = 0;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function firebaseIdToken(uid: string, provider: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: uid, user_id: uid, iat: now, exp: now + 3600, auth_time: now, firebase: { sign_in_provider: provider } };
  return `${b64({ alg: 'none' })}.${b64(claims)}.`;
}
const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const serverError = (message: string) => reply(400, { error: { code: 400, message, errors: [{ message }] } });
const session = (uid: string, provider: string) =>
  reply(200, { idToken: firebaseIdToken(uid, provider), refreshToken: `refresh-${uid}`, expiresIn: '3600', localId: uid });

// A nonce-bound Apple token verifies once. Any later presentation is a replay.
function presentAppleToken(token: string | null): Response | null {
  if (!token) return null;
  if (presented.has(token)) {
    replays += 1;
    return serverError('MISSING_OR_INVALID_NONCE : Duplicate credential received. Please try again with a new credential.');
  }
  presented.add(token);
  return null;
}

// The Apple ID already belongs to an existing apple.com user.
function linkReply(body: Body, appleToken: string | null): Response {
  const refused = presentAppleToken(appleToken);
  if (refused) return refused;
  if (body.returnIdpCredential !== true || !server.issuesPendingToken) {
    return serverError('FEDERATED_USER_ID_ALREADY_LINKED');
  }
  return reply(200, {
    kind: 'identitytoolkit#VerifyAssertionResponse',
    providerId: 'apple.com',
    federatedId: 'apple-sub',
    email: APPLE_EMAIL,
    oauthIdToken: appleToken,
    pendingToken: PENDING_TOKEN,
    errorMessage: 'FEDERATED_USER_ID_ALREADY_LINKED',
  });
}

function signInWithIdp(body: Body): Response {
  const appleToken = new URLSearchParams(String(body.postBody ?? '')).get('id_token');
  if (body.idToken) {
    events.push('link');
    return linkReply(body, appleToken);
  }
  events.push('destination-sign-in');
  if (body.pendingToken) {
    return body.pendingToken === PENDING_TOKEN && server.acceptsPendingToken
      ? session('existing-uid', 'apple.com')
      : serverError('INVALID_PENDING_TOKEN');
  }
  return presentAppleToken(appleToken) ?? session('existing-uid', 'apple.com');
}

async function transport(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = new URL(String(input)).pathname;
  const body = init?.body ? (JSON.parse(String(init.body)) as Body) : {};
  requests.push({ path, body });
  if (path.endsWith('accounts:signUp')) return session('anon-uid', 'anonymous');
  if (path.endsWith('accounts:signInWithIdp')) return signInWithIdp(body);
  if (path.endsWith('accounts:lookup')) {
    const uid = JSON.parse(Buffer.from(String(body.idToken).split('.')[1], 'base64url').toString()).sub;
    const providerUserInfo = uid === 'anon-uid' ? [] : [{ providerId: 'apple.com', rawId: 'apple-sub' }];
    return reply(200, { users: [{ localId: uid, providerUserInfo, createdAt: '1', lastLoginAt: '1' }] });
  }
  return serverError(`UNEXPECTED ${path}`);
}

const idpRequests = () => requests.filter(({ path }) => path.endsWith('accounts:signInWithIdp'));

// Everything a person, the library and the server would observe about one attempt.
async function attempt() {
  const result = await linkAccount(appleCredential(APPLE_ID_TOKEN, RAW_NONCE)).then(
    (outcome) => ({ outcome }),
    (error: { code?: string; stage?: string; facts?: object }) =>
      ({ error: { code: error.code, stage: error.stage, facts: error.facts } }),
  );
  return {
    ...result,
    events: [...events],
    replays,
    libraryDeleted: m.deleteData.mock.calls.length > 0,
    libraryRestored: m.restore.mock.calls.length > 0,
    signedInAs: auth?.currentUser?.uid,
  };
}

beforeEach(async () => {
  FetchProvider.initialize(transport as typeof fetch, Headers, Response);
  Object.assign(server, { issuesPendingToken: true, acceptsPendingToken: true });
  presented.clear();
  replays = 0;
  Object.values(m).forEach((mock) => mock.mockReset().mockResolvedValue(undefined));
  m.readSnapshot.mockResolvedValue({ rituals: [{ id: 'anon', data: {} }], completions: [], profile: [] });
  m.deleteData.mockImplementation(async () => { events.push('source-delete'); });
  await signOut(auth!);
  await signInAnonymously(auth!);
  requests.length = 0;
  events.length = 0;
});

afterAll(() => {
  FetchProvider.initialize(() => { throw new Error('network disabled in tests'); });
});

describe('Apple sign-in to an existing account (real @firebase/auth)', () => {
  it('switches with the pendingToken, deleting the library only after the sign-in succeeded', async () => {
    expect(await attempt()).toEqual({
      outcome: { status: 'switched', uid: 'existing-uid' },
      events: ['link', 'destination-sign-in', 'source-delete'],
      replays: 0,
      libraryDeleted: true,
      libraryRestored: false,
      signedInAs: 'existing-uid',
    });

    const [link, signIn, ...rest] = idpRequests();
    expect(link.body).toMatchObject({ returnIdpCredential: true, idToken: expect.any(String) });
    expect(String(link.body.postBody)).toContain(`nonce=${RAW_NONCE}`);
    // The one sign-in presents the pendingToken alone: no id token, no nonce.
    expect(signIn.body).toEqual({ requestUri: 'http://localhost', returnSecureToken: true, pendingToken: PENDING_TOKEN });
    expect(rest).toEqual([]);
    expect(m.saveJournal.mock.calls.map(([journal]) => [journal.stage, journal.destinationUid])).toEqual([
      ['snapshotted', 'existing-uid'],
      ['source-deleted', 'existing-uid'],
      ['switched', 'existing-uid'],
    ]);
    expect(m.finish).toHaveBeenCalledWith('existing-uid', expect.objectContaining({ stage: 'switched', sourceUid: 'anon-uid' }));
  });

  // The fix's one production premise failing: no pendingToken comes back.
  it('touches nothing and re-sends nothing when the conflict carries no pendingToken', async () => {
    server.issuesPendingToken = false;

    expect(await attempt()).toEqual({
      error: {
        code: 'sr/spent-credential',
        stage: 'conflict-credential',
        facts: { idpCredentialRequested: true, hasPendingToken: false },
      },
      events: ['link'],
      replays: 0,
      libraryDeleted: false,
      libraryRestored: false,
      signedInAs: 'anon-uid',
    });
    expect(idpRequests()).toHaveLength(1);
    expect(m.readSnapshot).not.toHaveBeenCalled();
    expect(m.saveJournal).not.toHaveBeenCalled();
  });

  it('leaves the library untouched when the existing account refuses the pendingToken', async () => {
    server.acceptsPendingToken = false;

    expect(await attempt()).toEqual({
      error: {
        code: 'auth/invalid-credential',
        stage: 'destination-sign-in',
        facts: { idpCredentialRequested: true, hasPendingToken: true },
      },
      events: ['link', 'destination-sign-in'],
      replays: 0,
      libraryDeleted: false,
      libraryRestored: false,
      signedInAs: 'anon-uid',
    });
    expect(m.readSnapshot).not.toHaveBeenCalled();
    expect(m.saveJournal).not.toHaveBeenCalled();
  });
});
