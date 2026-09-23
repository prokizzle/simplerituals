import { describe, it, expect, beforeEach, vi } from 'vitest';

const {
  clearJournalMock,
  deleteDataMock,
  linkMock,
  loadCompletionsMock,
  loadRitualsMock,
  readSnapshotMock,
  revenueCatLogInMock,
  saveJournalMock,
  setStateMock,
  signInMock,
  verifySnapshotMock,
  writeSnapshotMock,
} = vi.hoisted(() => ({
  clearJournalMock: vi.fn(),
  deleteDataMock: vi.fn(),
  linkMock: vi.fn(),
  loadCompletionsMock: vi.fn().mockResolvedValue(undefined),
  loadRitualsMock: vi.fn().mockResolvedValue(undefined),
  readSnapshotMock: vi.fn(),
  revenueCatLogInMock: vi.fn(),
  saveJournalMock: vi.fn(),
  setStateMock: vi.fn(),
  signInMock: vi.fn(),
  verifySnapshotMock: vi.fn(),
  writeSnapshotMock: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  OAuthProvider: class {
    id: string;
    constructor(id: string) {
      this.id = id;
    }
    credential(opts: { idToken: string; rawNonce: string }) {
      return { provider: this.id, ...opts };
    }
    static credentialFromError() {
      return null;
    }
  },
  GoogleAuthProvider: {
    credential: (idToken: string) => ({ provider: 'google.com', idToken }),
    credentialFromError: () => null,
  },
  linkWithCredential: (...args: unknown[]) => linkMock(...args),
  signInWithCredential: (...args: unknown[]) => signInMock(...args),
}));

vi.mock('./config', () => ({ auth: { currentUser: { uid: 'anon-uid' } } }));
vi.mock('./dataReset', () => ({ deleteAllUserData: deleteDataMock }));
vi.mock('./accountMigration', () => ({
  clearMigrationJournal: clearJournalMock,
  loadMigrationJournal: vi.fn(),
  mergeAccountSnapshots: vi.fn((anonymous, existing) => ({
    ...existing,
    rituals: [...existing.rituals, ...anonymous.rituals],
  })),
  readAccountSnapshot: readSnapshotMock,
  saveMigrationJournal: saveJournalMock,
  verifyAccountSnapshot: verifySnapshotMock,
  writeAccountSnapshot: writeSnapshotMock,
}));
vi.mock('../store/ritualStore', () => ({
  useRitualStore: {
    setState: setStateMock,
    getState: () => ({
      loadCompletions: loadCompletionsMock,
      loadRituals: loadRitualsMock,
    }),
  },
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('react-native-purchases', () => ({ default: { logIn: revenueCatLogInMock } }));

import {
  appleCredential,
  googleCredential,
  linkAccount,
} from './accountLinking';
import { resumePendingAccountMigration } from './accountMigrationFlow';
import { auth } from './config';

describe('credential builders', () => {
  it('appleCredential carries the apple provider, idToken, and rawNonce', () => {
    expect(appleCredential('tok', 'nonce')).toEqual({ provider: 'apple.com', idToken: 'tok', rawNonce: 'nonce' });
  });

  it('googleCredential carries the google provider and idToken', () => {
    expect(googleCredential('gtok')).toEqual({ provider: 'google.com', idToken: 'gtok' });
  });
});

describe('linkAccount', () => {
  beforeEach(() => {
    linkMock.mockReset();
    signInMock.mockReset();
    readSnapshotMock.mockReset();
    readSnapshotMock
      .mockResolvedValueOnce({ rituals: [{ id: 'anon' }], completions: [], profile: [] })
      .mockResolvedValue({ rituals: [{ id: 'existing' }], completions: [], profile: [] });
    saveJournalMock.mockReset().mockResolvedValue(undefined);
    deleteDataMock.mockReset().mockResolvedValue(undefined);
    writeSnapshotMock.mockReset().mockResolvedValue(undefined);
    verifySnapshotMock.mockReset().mockResolvedValue(true);
    revenueCatLogInMock.mockReset().mockResolvedValue({ customerInfo: {} });
    clearJournalMock.mockReset().mockResolvedValue(undefined);
    setStateMock.mockReset();
    loadCompletionsMock.mockReset().mockResolvedValue(undefined);
    loadRitualsMock.mockReset().mockResolvedValue(undefined);
    (auth as { currentUser: unknown }).currentUser = { uid: 'anon-uid' };
  });

  it("links in place and returns the upgraded user's uid", async () => {
    linkMock.mockResolvedValue({ user: { uid: 'anon-uid' } });
    expect(await linkAccount({} as never)).toEqual({ status: 'linked', uid: 'anon-uid' });
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("switches to the existing account when the credential is already in use", async () => {
    linkMock.mockRejectedValue({ code: 'auth/credential-already-in-use' });
    signInMock.mockResolvedValue({ user: { uid: 'existing-uid' } });
    expect(await linkAccount({} as never)).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(saveJournalMock).toHaveBeenNthCalledWith(1, expect.objectContaining({
      sourceUid: 'anon-uid',
      stage: 'snapshotted',
    }));
    expect(deleteDataMock).toHaveBeenCalledWith('anon-uid');
    expect(writeSnapshotMock).toHaveBeenCalledWith(
      'existing-uid',
      expect.objectContaining({ rituals: [{ id: 'existing' }, { id: 'anon' }] }),
    );
    expect(verifySnapshotMock).toHaveBeenCalledWith(
      'existing-uid',
      expect.objectContaining({ rituals: [{ id: 'existing' }, { id: 'anon' }] }),
    );
    expect(revenueCatLogInMock).toHaveBeenCalledWith('existing-uid');
    expect(clearJournalMock).toHaveBeenCalledOnce();
    expect(deleteDataMock.mock.invocationCallOrder[0])
      .toBeLessThan(signInMock.mock.invocationCallOrder[0]);
    expect(revenueCatLogInMock.mock.invocationCallOrder[0])
      .toBeLessThan(clearJournalMock.mock.invocationCallOrder[0]);
  });

  it('restores the anonymous snapshot when switching credentials fails', async () => {
    linkMock.mockRejectedValue({ code: 'auth/credential-already-in-use' });
    signInMock.mockRejectedValue(new Error('offline'));

    await expect(linkAccount({} as never)).rejects.toThrow('offline');
    expect(writeSnapshotMock).toHaveBeenCalledWith(
      'anon-uid',
      expect.objectContaining({ rituals: [{ id: 'anon' }] }),
    );
    expect(verifySnapshotMock).toHaveBeenCalledWith(
      'anon-uid',
      expect.objectContaining({ rituals: [{ id: 'anon' }] }),
    );
    expect(clearJournalMock).toHaveBeenCalledOnce();
  });

  it('keeps the journal when destination verification fails after switching', async () => {
    linkMock.mockRejectedValue({ code: 'auth/credential-already-in-use' });
    signInMock.mockResolvedValue({ user: { uid: 'existing-uid' } });
    verifySnapshotMock.mockResolvedValue(false);

    await expect(linkAccount({} as never)).rejects.toThrow('Could not verify migrated account data');
    expect(clearJournalMock).not.toHaveBeenCalled();
    expect(writeSnapshotMock).not.toHaveBeenCalledWith(
      'anon-uid',
      expect.anything(),
    );
    expect(setStateMock).toHaveBeenCalledWith({
      uid: 'existing-uid',
      isAuthenticated: true,
      error: null,
    });
    expect(loadCompletionsMock).toHaveBeenCalledOnce();
    expect(loadRitualsMock).toHaveBeenCalledOnce();
  });

  it('returns switched when a retry finishes the migration after the first verify fails', async () => {
    linkMock.mockRejectedValue({ code: 'auth/credential-already-in-use' });
    signInMock.mockResolvedValue({ user: { uid: 'existing-uid' } });
    verifySnapshotMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    expect(await linkAccount({} as never)).toEqual({ status: 'switched', uid: 'existing-uid' });
    expect(clearJournalMock).toHaveBeenCalledOnce();
    expect(setStateMock).toHaveBeenCalledWith({
      uid: 'existing-uid',
      isAuthenticated: true,
      error: null,
    });
  });

  it('resumes a switched migration before clearing its journal', async () => {
    const { loadMigrationJournal } = await import('./accountMigration');
    readSnapshotMock.mockReset().mockResolvedValue({
      rituals: [{ id: 'existing' }],
      completions: [],
      profile: [],
    });
    vi.mocked(loadMigrationJournal).mockResolvedValueOnce({
      sourceUid: 'anon-uid',
      destinationUid: 'existing-uid',
      stage: 'switched',
      snapshot: { rituals: [{ id: 'anon' }], completions: [], profile: [] },
    } as never);

    await resumePendingAccountMigration('existing-uid');

    expect(writeSnapshotMock).toHaveBeenCalledWith(
      'existing-uid',
      expect.objectContaining({ rituals: [{ id: 'existing' }, { id: 'anon' }] }),
    );
    expect(clearJournalMock).toHaveBeenCalledOnce();
  });

  it('leaves another account migration pending without blocking startup', async () => {
    const { loadMigrationJournal } = await import('./accountMigration');
    vi.mocked(loadMigrationJournal).mockResolvedValueOnce({
      sourceUid: 'old-anon',
      destinationUid: 'old-existing',
      stage: 'switched',
      snapshot: { rituals: [{ id: 'preserved' }], completions: [], profile: [] },
    } as never);

    await expect(resumePendingAccountMigration('current-user')).resolves.toBeUndefined();
    expect(saveJournalMock).not.toHaveBeenCalled();
    expect(writeSnapshotMock).not.toHaveBeenCalled();
    expect(clearJournalMock).not.toHaveBeenCalled();
  });

  it('rethrows unexpected errors instead of swallowing them', async () => {
    linkMock.mockRejectedValue({ code: 'auth/network-request-failed' });
    await expect(linkAccount({} as never)).rejects.toMatchObject({ code: 'auth/network-request-failed' });
    expect(signInMock).not.toHaveBeenCalled();
  });

  it('throws when there is no authenticated user to link', async () => {
    (auth as { currentUser: unknown }).currentUser = null;
    await expect(linkAccount({} as never)).rejects.toThrow('No authenticated user to link');
  });
});
