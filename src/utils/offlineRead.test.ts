import { describe, expect, it } from 'vitest';
import { isOfflineRead } from './offlineRead';

describe('isOfflineRead', () => {
  it.each([
    [
      'getDocsFromServer offline',
      'Failed to get documents from server. (However, these documents may exist in the local cache. Run again without setting source to "server" to retrieve the cached documents.)',
    ],
    ['getDoc offline', 'Failed to get document because the client is offline.'],
  ])('is true for the SDK message a server-only read rejects with when it cannot reach the backend (%s)', (_label, message) => {
    expect(isOfflineRead({ code: 'unavailable', message })).toBe(true);
  });

  it.each([
    ['unavailable from the backend itself', { code: 'unavailable', message: 'The service is currently unavailable.' }],
    ['unavailable with no message', { code: 'unavailable' }],
    ['another Firestore code', { code: 'permission-denied', message: 'Failed to get documents from server.' }],
    ['an error with no code', new Error('Failed to get documents from server.')],
    ['null', null],
    ['undefined', undefined],
  ])('is false for %s', (_label, error) => {
    expect(isOfflineRead(error)).toBe(false);
  });
});
