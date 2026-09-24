# Decision: Apple token revocation runs on a server endpoint, never in the client

## Context
Apps offering Sign in with Apple must revoke the user's token on account deletion.
`SPEC.md` §R4 cites Firebase's Apple auth guide for the sequence "reauthenticate,
obtain authorization code, revoke token, delete account", and §R5 cites Apple's
technote TN3194, noting "Sign in with Apple deletion ! revoke tokens; manual revoke
fallback only when token/code unavailable."

Revocation needs the team's Apple client secret, which must never ship in an app
bundle — `SPEC.md` §C9 states "private secrets ⊥ client", and V11 requires the
endpoint to keep "the Apple secret server-only".

## Decision
During reauthentication the client obtains a fresh Apple authorization code from
`requestAppleCredential()` — the same helper `signInWithApple()` uses — force-refreshes
the Firebase ID token, and POSTs to a Cloud Function:

```ts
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
```

That throw propagates out of `reauthenticate` in `runAccountDeletion`, aborting
deletion before `deleteData` is ever called.

The endpoint host is derived from the Firebase project id, following the same override
the Firebase config uses:

```ts
const PROJECT_ID = process.env.EXPO_PUBLIC_FB_PROJECT_ID || 'goodparts-prod';
const REGION = 'us-central1';
const ENDPOINT = `https://${REGION}-${PROJECT_ID}.cloudfunctions.net/simpleRitualsAppleRevoke`;
```

with a comment explaining that this is "so a dev or staging build talks to that
project's function instead of shipping real Apple authorization codes and Firebase ID
tokens to production", and noting that "Static member access is required for Metro to
inline the value at build time." `SPEC.md` I.revoke pins the contract:
`simpleRitualsAppleRevoke` in the monorepo's `backend/firebase/functions/` (decision 028),
`POST https://us-central1-<project>.cloudfunctions.net/simpleRitualsAppleRevoke`,
`Authorization: Bearer <Firebase ID token>` + `{authorizationCode}`, `204`. The name,
region and project are compiled into every shipped build, so they cannot change.

Apple's replay protection is honoured in `src/auth/appleSignIn.ts`: a random raw nonce
is generated with `Crypto.randomUUID()`, its SHA-256 hash is presented to Apple via
`AppleAuthentication.signInAsync({ nonce: hashedNonce })`, and the raw value is
returned for building the credential — "Apple verifies the SHA-256 hash of the nonce
while the backend verifies the raw value, so we send the hash to Apple and the raw
nonce on."

`src/firebase/appleRevocation.test.ts` covers all four properties: the exact request
shape with `getIdToken(true)`, the `Apple revocation failed (502)` rejection, and both
project-override cases (`goodparts-staging` and the production default).

## Rationale
Keeping the Apple secret server-only is non-negotiable and is written into both §C9
and V11.

Forcing a fresh ID token (`getIdToken(true)`) lets the endpoint bind the request to
the caller's uid and reject replays — V11 requires that it "verifies uid/provider,
rejects replay … idempotently revokes before auth-user deletion."

Following the project override prevents a staging build from leaking real
authorization codes and ID tokens into production; there is a dedicated regression
test named "follows the Firebase project override to a non-prod function".

Failing loudly on a non-ok response is what keeps deletion from reporting success with
the Apple link still live — V11 ends "failure ⊥ success", and the test is named
"rejects backend failures so deletion cannot report success."

Getting the nonce direction backwards produces an opaque credential rejection that is
very hard to diagnose, so one helper owns it for both sign-in and deletion reauth.

## Alternatives Considered
- **Revoke directly from the client** — impossible without shipping the Apple client
  secret in the bundle.
- **Skip revocation and rely on Apple's manual "Stop using Apple ID" flow** — rejected:
  §R5 records that Apple's technote treats manual revoke as a fallback only, for when a
  token or code is unavailable.
- **Hardcode the endpoint host** — rejected: dev and staging builds would hit the
  production function with real credentials; the override plus its test exists for
  exactly this.
- **Treat revocation failure as non-fatal** — rejected: deletion would claim more than it
  did, violating V11 and V12.
- **Separate helpers for sign-in and deletion reauth** — rejected: it duplicates nonce
  handling and risks the two drifting apart.

## Outcomes
- 2026-09-23 — Every Cloud Function in `goodparts-prod` was deleted, this endpoint with them,
  and it began answering 404. Deletion failed closed as designed: the throw stopped it before
  `deleteData`, nothing was deleted, and the app showed "Deletion incomplete". The cost is
  that no Apple-linked person could delete their account, which fails guideline 5.1.1(v). The
  function was restored with the rules to the monorepo's `backend/firebase/` (SIM-212,
  decision 028), and its deploy is pending.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Permanent account deletion](../intent/feature-permanent-account-deletion.md)
- [Decision: Account deletion as an ordered state machine with injected side effects](009-provider-aware-deletion-state-machine.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: The Firestore rules and the Apple revoke function live in the monorepo's backend/firebase](028-rules-and-revoke-function-in-backend-firebase.md)
- [Pattern: Ordered destructive flow with injected side effects and a re-entrancy guard](../knowledge/patterns/injected-steps-state-machine.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
