import { describe, it, expect, beforeEach, vi } from 'vitest';

const { getDocsMock, cacheGetDocsMock, deleteDocMock, deleteUserMock } = vi.hoisted(() => ({
  getDocsMock: vi.fn(),
  cacheGetDocsMock: vi.fn(),
  deleteDocMock: vi.fn(),
  deleteUserMock: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: (...a: unknown[]) => ({ path: a.slice(2).join('/') }),
  doc: (...a: unknown[]) => ({ path: a.slice(2).join('/') }),
  // The server read. getDocs may answer from the cache, so it is a separate mock.
  getDocsFromServer: (...a: unknown[]) => getDocsMock(...a),
  getDocs: (...a: unknown[]) => cacheGetDocsMock(...a),
  deleteDoc: (...a: unknown[]) => deleteDocMock(...a),
}));

vi.mock('firebase/auth', () => ({ deleteUser: (...a: unknown[]) => deleteUserMock(...a) }));

vi.mock('./config', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));

import { deleteAllUserData, deleteAccount } from './dataReset';

function snapshotOf(ids: string[]) {
  return { docs: ids.map((id) => ({ id })) };
}

describe('deleteAllUserData', () => {
  beforeEach(() => {
    getDocsMock.mockReset();
    deleteDocMock.mockReset().mockResolvedValue(undefined);
  });

  it('deletes every doc across rituals, completions, profile, and installations', async () => {
    // one doc in each of the four subcollections
    getDocsMock.mockResolvedValue(snapshotOf(['a']));
    await deleteAllUserData('u1');
    expect(getDocsMock).toHaveBeenCalledTimes(4);
    expect(deleteDocMock).toHaveBeenCalledTimes(4);
  });

  // The push registration is written by the shared backend, not this app, so it
  // was missed — and a deletion request that leaves a live FCM token behind has
  // not deleted the user's data.
  it('enumerates the installations subcollection', async () => {
    getDocsMock.mockResolvedValue(snapshotOf(['inst-1']));
    await deleteAllUserData('u1');
    const enumerated = getDocsMock.mock.calls.map((call) => (call[0] as { path: string }).path);
    expect(enumerated).toContain('u1/installations');
    expect(deleteDocMock).toHaveBeenCalledWith({ path: 'u1/installations/inst-1' });
  });

  it('handles empty subcollections without deleting anything', async () => {
    getDocsMock.mockResolvedValue(snapshotOf([]));
    await deleteAllUserData('u1');
    expect(deleteDocMock).not.toHaveBeenCalled();
  });

  // Offline, getDocs resolves from the in-memory cache, usually empty, so the
  // delete would enumerate nothing and report success. An account switch then
  // adopted the destination with the anonymous library still in place.
  it('enumerates from the server, and deletes nothing when it is unreachable', async () => {
    getDocsMock.mockRejectedValue({ code: 'unavailable' });
    await expect(deleteAllUserData('u1')).rejects.toMatchObject({ code: 'unavailable' });
    expect(cacheGetDocsMock).not.toHaveBeenCalled();
    expect(deleteDocMock).not.toHaveBeenCalled();
  });
});

describe('deleteAccount', () => {
  beforeEach(() => {
    getDocsMock.mockResolvedValue(snapshotOf([]));
    deleteUserMock.mockReset().mockResolvedValue(undefined);
  });

  it('deletes data then the auth user', async () => {
    await deleteAccount('u1');
    expect(deleteUserMock).toHaveBeenCalledTimes(1);
  });

  it('reports auth deletion failure instead of claiming success', async () => {
    deleteUserMock.mockRejectedValue({ code: 'auth/requires-recent-login' });
    await expect(deleteAccount('u1')).rejects.toMatchObject({
      code: 'auth/requires-recent-login',
    });
  });
});
