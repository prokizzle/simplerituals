# Decision: A known credential switches with the conflict's pendingToken, and the destination is proven before the source is deleted

## Context
[Decision 008](008-durable-migration-journal-and-merge.md) turned a credential collision into
a restore. It chose the switch credential as
`OAuthProvider.credentialFromError(e) ?? GoogleAuthProvider.credentialFromError(e) ?? credential`,
and it fixed the order: snapshot, journal, delete the source, sign in, merge. Its rationale called
deleting before the sign-in "forced by per-user rules".

On 2026-09-24 at 04:34 UTC that path failed in production for a returning Apple user on build 24
(SIM-218):
- Auth accepted the Apple token and answered `credential-already-in-use`, because the Apple ID
  already had an account.
- The app deleted all 28 documents of the anonymous library.
- It then failed to sign in to the existing account, wrote the library back and showed
  "Sign-in failed".
- Nothing was reported.

Every returning Apple user hits this on every attempt.

The cause was verified against the installed `@firebase/auth` 1.13.2, driven through a faked
transport:
- `linkWithCredential` with an `OAuthCredential` never sends `returnIdpCredential`. Only the popup
  and redirect flows set it. Without it, Identity Toolkit answers `FEDERATED_USER_ID_ALREADY_LINKED`
  with a bare 400 that carries no IdP credential.
- Both `credentialFromError` calls therefore return `null`. `?? credential` then hands the switch
  the same Apple id token and raw nonce that the link has just presented.
- An Apple credential is single-use. Firebase refuses the second use with
  `MISSING_OR_INVALID_NONCE : Duplicate credential received`, which reaches JavaScript as
  `auth/missing-or-invalid-nonce`.
- By then the switch had already deleted the source, so it restored it.
- `useAccountSignIn` alerted and dropped the error, so the code was never seen.

The Auth emulator accepts a replayed token and never issues a pendingToken, which is why emulator
runs of the switch passed.

## Decision
**1. The link asks for the IdP credential, and a conflict switches with its pendingToken.**
- `withIdpCredentialOnConflict` (`src/firebase/linkCredential.ts`) derives a credential whose
  request adds `returnIdpCredential: true` for that one link. The original credential is left
  untouched, and no global fetch is patched.
- With the flag, a conflict comes back as `200` plus `errorMessage` and the IdP credential,
  including a `pendingToken`. `credentialFromError` builds a credential from it that sends the
  pendingToken alone, with no id token and no nonce.
- `pickSwitchCredential` never returns a spent token. It prefers a carried pendingToken.
- A nonce-bound credential (Apple) that comes back without a pendingToken yields `null`.
  `linkAccount` then fails with stage `conflict-credential` and code `sr/spent-credential`,
  before anything is read, journalled or deleted.
- A Google id token carries no nonce, so it may still be reused.

**2. The destination is proven before the source is touched.** `switchToExistingAccount`
(`src/firebase/accountSwitch.ts`) runs in this order:
1. `signInDetached` (`src/firebase/destinationSession.ts`) signs in to the existing account on a
   throwaway Firebase app whose Auth keeps its session in memory. The app's own session stays the
   anonymous source. If this fails, the throwaway app is deleted and the error is thrown. There is
   nothing to undo.
2. Settle any journal already pending, the way the next launch would
   (`resumePendingAccountMigration(sourceUid)`). A failed restore keeps the only full copy of the
   library in the one journal key, and step 3 would otherwise save over it. If the settle fails, or
   a journal this account cannot settle remains, the switch stops at stage `pending-journal`
   (code `sr/pending-migration` for the latter) with nothing deleted.
3. Snapshot the source and journal `'snapshotted'`, with `destinationUid` recorded from the start.
4. Delete the source while the app is still signed in as it, then journal `'source-deleted'`.
5. `updateCurrentUser(auth, destination.user)` moves the proven session onto the app's persisted
   Auth. Then journal `'switched'`.
6. `finishAccountMigration`, unchanged: merge, write, verify, `Purchases.logIn`, clear the journal.
7. Delete the throwaway app.

Every read the switch relies on goes to the server (`getDocsFromServer`): the snapshot, the
delete's enumeration, the destination read in the merge, and every read-back verify. Under React
Native, Firestore keeps an in-memory cache with eager GC, and offline `getDocs` resolves from it,
usually empty, instead of rejecting. Before this decision an offline window failed at the sign-in
and restored. Once the destination is proven first, the flow carries on past that read, so a cache
read would journal an empty library, delete nothing, adopt the destination and merge nothing,
leaving the anonymous library orphaned. A server read fails at `source-snapshot` instead.

The point of no return is `auth.currentUser.uid === destinationUid`, read from Auth rather than
from a flag. Before it, a failure restores the source. After it, the merge is retried and the
journal is kept for the next launch.

**3. Every sign-in failure except a cancel is reported, with nothing sensitive in it.**
- `AccountLinkError` (`src/backend/accountLinkError.ts`) carries only:
  - the failing stage;
  - the provider id;
  - a code that matches `^[\w./-]{1,64}$`, or `unknown`;
  - boolean facts: `idpCredentialRequested`, `hasPendingToken`, `restoreFailed`.
- `useAccountSignIn` calls `reportSignInFailure`, which reports a new `SignInFailure` error through
  `reportHandledError`. The stage and code become tags, and `['sign-in-failed', stage, code]`
  becomes the fingerprint. Failures that never reached a Firebase `AccountLinkError` still name
  where they came from: `link-precondition` for provider/native setup failures, and
  `supabase-link` for the alternate backend's own rejected link path.
- The provider's error object is never forwarded. Once the link asks for the IdP credential, that
  object's `customData` holds the Apple id token, the pendingToken and the email.

This supersedes decision 008's credential choice and its delete-before-sign-in order. Decision
008's collision scope, journal, merge and verification decisions stand.

## Rationale
- **The pendingToken flow is the platform's own protocol.**
  - The v8 JS SDK set `returnIdpCredential` on every link.
  - The native iOS SDK sets it on every verifyAssertion, and Firebase documents the credential
    that results as the way to recover an Apple conflict.
  - The modular SDK dropped the flag for `OAuthCredential` alone.

  Using the pendingToken keeps one Apple prompt and changes nothing the person sees.
- **Per-user rules require only that the source's owner deletes it.** They do not require the
  sign-in to come after the delete. A second Auth instance keeps the owner session in place while
  the destination is proven. That removes the order decision 008 treated as forced, and it leaves
  no orphaned copy.
- **`updateCurrentUser` is the public API for moving a user between Auth instances of one project.**
  The SDK checks that the apiKey matches and then clones the user. The app's listeners fire as they
  did after `signInWithCredential`.
- **A report needs the stage, the code and the facts, not the error.**
  - The stage says which half failed.
  - The code says why.
  - The facts tell three cases apart: production gave no pendingToken, production refused it, or
    an SDK upgrade broke the flag.

  The error object has to be stripped out, because the flag puts tokens and the email onto it.

## Alternatives Considered
- **A second Apple sheet with a new nonce.** Rejected: it is deterministic, but it is a UX change,
  two Face ID sheets. It is kept as the contingency if production does not issue a pendingToken to
  a JS link.
- **Call `accounts:signInWithIdp` by hand.** Rejected: it duplicates a private RPC, and after a
  successful link the SDK's user and tokens would have to be reconciled by hand.
- **Sign in first and never link.** Rejected: every new Apple user would get a new uid. A purchase
  made before sign-in would not follow, because RevenueCat is bound to the uid
  ([decision 011](011-revenuecat-lifetime-only-and-uid-bound.md)). That breaks the path that works
  today.
- **React Native Firebase or the native SDK.** Rejected: it is a native change, so it needs a store
  build, and its bridge has not passed the updated credential through in the past.
- **Keep deleting first (decision 008).** Rejected: every failed attempt deletes and rewrites the
  library. The restore is not lossless either:
  - it loses the server-managed profile fields;
  - it never restores `installations`;
  - it loses writes made during the attempt.

  A failed restore leaves the library only in device storage.
- **Switch first and leave the source.** Rejected: nothing is deleted before the sign-in, but a
  second copy of the library stays under a dead anonymous uid. No in-app path can delete that copy,
  which breaks the permanent-deletion promise.
- **Also write and verify the destination before deleting**, with a second Firestore client on the
  throwaway app. Not taken now. It would close the post-delete window that the journal already
  covers. The cost is a second React Native Firestore client, threaded through snapshot read, write
  and verify. It is a possible later hardening.

## Consequences
- **The flag relies on `buildRequest`, which is private SDK API.**
  - `src/firebase/accountLinking.sdk.test.ts` drives the real installed SDK through its
    `FetchProvider` seam. A firebase upgrade that renames or bypasses the method therefore fails CI.
  - If the method were ever missing at runtime, the link would still work. A conflict would then
    fail with `conflict-credential` and `idpCredentialRequested: false` rather than replay the token.
- **One premise cannot be verified outside production.** The premise is that goodparts-prod returns
  a pendingToken to a JS link that sends the flag, and accepts that pendingToken alone. If it is
  wrong:
  - the switch fails without touching any data;
  - the person sees today's "Sign-in failed";
  - the Sentry fingerprint names the case.
- **A second Firebase app exists while a switch runs.** It persists nothing and is deleted
  afterwards.
- **The empty anonymous Auth user remains after a switch**, as before.

## Outcomes
- 2026-09-24 (SIM-218) — Implemented as specified.
  - `src/firebase/accountLinking.sdk.test.ts` failed 3 of 3 on the previous code. Its first case
    reproduced production step for step: `auth/missing-or-invalid-nonce`, the library deleted
    before the sign-in, one replay of the spent Apple token, the library restored, and the user
    still anonymous. On this change all 3 pass.
  - Mutation checks confirmed that dropping the flag, removing the spent-nonce guard, forwarding
    the raw error, or replacing the session check with an unconditional restore each fails the
    suite.
  - The app's gates are green, and the iOS runtime version still resolves to build 24's
    `40c58aba36d77d4eee5c30dc79d9a3dcdbacf8aa`.
  - Review round 1 added the pending-journal settle (step 2) and the server-only reads. Both came
    from review findings, not production: a retry after a failed restore overwrote the journal
    with a partial snapshot, and an offline window after the proof read an empty snapshot from the
    cache. `src/firebase/accountSwitch.retry.test.ts` drives the real switch and resume flow
    through the first case; before the settle the destination received one of three rituals.
- 2026-09-26 (SIM-220) — Review leftovers tightened two edges without changing the happy path.
  - A rejected `updateCurrentUser` that moved the in-memory session but failed to persist it no
    longer reports a clean switch. The flow re-adopts the source session and restores the source
    library instead, so the failed switch matches the feature promise that failed attempts leave the
    library untouched.
  - If that rollback `updateCurrentUser` also rejects after moving the session back to the source
    uid, the flow still restores immediately in the current session **but keeps the journal**. A
    cold start that persisted the destination session can therefore still finish forward instead of
    losing the only recovery record.
  - If the rollback leaves the live session on the destination uid, the flow now finishes the
    merge and rebinds the store to that destination session instead of throwing a raw error over a
    mismatched auth/store pair. It still keeps the journal, so the next launch can resolve
    whichever auth session really persisted.
  - A retained source-side journal no longer stays frozen at the pre-restore snapshot. After a
    successful source recovery it is refreshed from the restored source account immediately, and
    later successful source-side writes refresh it again. A retry or a destination cold start
    therefore cannot replay the old snapshot over newer source edits.
  - Those retained-journal refreshes are now serialized through one queue, so a slower earlier
    refresh cannot overwrite a newer snapshot. And once a source-side write has committed, a
    journal-refresh failure no longer turns that user write into a visible failure; it is reported
    and retried in the background instead.
  - Sign-in failures that never became an `AccountLinkError` now group under explicit origins
    (`link-precondition`, `supabase-link`) instead of the old catch-all `provider` stage.
- Pending, and only visible in production: whether goodparts-prod issues and accepts the
  pendingToken for a JS link. After the OTA, read Sentry's `sign-in-failed` issues by stage and
  code:
  - `destination-sign-in` with `hasPendingToken: true` means production refused the pendingToken.
  - `conflict-credential` with `hasPendingToken: false` means production issued none. Either case
    calls for the second-sheet contingency.
  - `conflict-credential` with `idpCredentialRequested: false` means a firebase upgrade broke the
    flag.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Feature: Optional account linking](../intent/feature-optional-account-linking.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](008-durable-migration-journal-and-merge.md)
  — superseded in part by this decision
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Handled failures are reported, not just logged](023-report-handled-errors-to-sentry.md)
- [Decision: EAS Update, gated by a fingerprint runtime version](025-eas-update-fingerprint-runtime.md)
- [Pattern: Staged durable journal with restore, existing-first merge and read-back verification](../knowledge/patterns/staged-migration-journal.md)

## Status
- **Created**: 2026-09-24 (Phase: Build)
- **Status**: Accepted
- **Note**: Written for SIM-218 before the implementation. Supersedes decision 008's credential
  choice and its delete-before-sign-in order.
