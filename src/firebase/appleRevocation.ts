import type { User } from 'firebase/auth';

// Follow the same project override as src/firebase/config.ts so a dev or
// staging build talks to that project's function instead of shipping real Apple
// authorization codes and Firebase ID tokens to production. Static member
// access is required for Metro to inline the value at build time — a dynamic
// key would not be inlined. Region matches the function's declared region in
// feeling-mindful-backend/functions/src/simple-rituals-apple-revoke.ts.
const PROJECT_ID = process.env.EXPO_PUBLIC_FB_PROJECT_ID || 'goodparts-prod';
const REGION = 'us-central1';
const ENDPOINT = `https://${REGION}-${PROJECT_ID}.cloudfunctions.net/simpleRitualsAppleRevoke`;

export async function revokeAppleAuthorizationCode(
  authorizationCode: string,
  user: User,
): Promise<void> {
  const idToken = await user.getIdToken(true);
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${idToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ authorizationCode }),
  });
  if (!response.ok) throw new Error(`Apple revocation failed (${response.status})`);
}
