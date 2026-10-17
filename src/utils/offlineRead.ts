/**
 * A server-only Firestore read (getDocsFromServer / getDocFromServer) that cannot reach the
 * backend rejects with `unavailable` and one of the SDK's two fixed client-side messages below.
 * That is expected on any foreground without a network, so callers skip reporting it. An
 * `unavailable` with any other message (the backend itself refusing or down) is still reported,
 * as is every other code.
 */
const CLIENT_OFFLINE_MESSAGES = [
  'Failed to get documents from server.',
  'Failed to get document because the client is offline.',
] as const;

export function isOfflineRead(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null | undefined;
  if (e?.code !== 'unavailable' || typeof e.message !== 'string') return false;
  const message = e.message;
  return CLIENT_OFFLINE_MESSAGES.some((m) => message.startsWith(m));
}
