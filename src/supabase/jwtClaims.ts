/**
 * The access-token claims the Simple Rituals session bind reads (SIM-236; port of BecomingOne's,
 * itself GoodParts' GOO-855 jwtClaims). Decoded locally, never verified: they only steer client-side decisions (whether to try
 * a bind, which session a refresh would touch). The server verifies the token on every request.
 *
 *   sessionId    `session_id`, the auth.sessions row the token belongs to. Session has no field for
 *                it, and it is what the bind is keyed on.
 *   isAnonymous  `is_anonymous === true`.
 *   app          `app`, stamped by the access-token hook once the session is bound. The hook never
 *                writes app:null, so a missing claim means unbound.
 */
export interface AccessTokenClaims {
  sessionId: string | null;
  isAnonymous: boolean;
  app: string | null;
}

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BITS_PER_CHAR = 6;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xFF;

/**
 * Base64url (unpadded) to a string, decoding the bytes as UTF-8. Hand-rolled because Hermes has no
 * dependable atob, and TextDecoder support varies across the Hermes versions the apps ship. Throws on a character outside the alphabet or on invalid UTF-8.
 */
function decodeBase64UrlUtf8(input: string): string {
  let buffer = 0;
  let bits = 0;
  let percentEncoded = '';
  for (const char of input.replace(/=+$/, '')) {
    const value = BASE64URL_ALPHABET.indexOf(char);
    if (value === -1) throw new Error('not base64url');
    buffer = (buffer << BITS_PER_CHAR) | value;
    bits += BITS_PER_CHAR;
    if (bits >= BITS_PER_BYTE) {
      bits -= BITS_PER_BYTE;
      const byte = (buffer >> bits) & BYTE_MASK;
      percentEncoded += `%${byte.toString(16).padStart(2, '0')}`;
    }
  }
  // decodeURIComponent decodes %XX sequences as UTF-8 and throws a URIError on invalid UTF-8.
  return decodeURIComponent(percentEncoded);
}

/** The claims, or null when the token is not a three-part JWT with a JSON object payload. */
export function accessTokenClaims(accessToken: string): AccessTokenClaims | null {
  const segments = accessToken.split('.');
  if (segments.length !== 3) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(decodeBase64UrlUtf8(segments[1]));
  } catch {
    return null;
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;
  const claims = payload as Record<string, unknown>;
  const sessionId = claims.session_id;
  return {
    sessionId: typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null,
    isAnonymous: claims.is_anonymous === true,
    app: typeof claims.app === 'string' ? claims.app : null,
  };
}
