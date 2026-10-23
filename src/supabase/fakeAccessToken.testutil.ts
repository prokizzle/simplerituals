/**
 * Test helper: a JWT-shaped token whose payload is `payload` (base64url, unpadded, unsigned). Only
 * tests import it; no app code does, so Metro never bundles it.
 */
export function fakeAccessToken(payload: unknown): string {
  const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const base64url = Buffer.from(json, 'utf8')
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return `header.${base64url}.signature`;
}
