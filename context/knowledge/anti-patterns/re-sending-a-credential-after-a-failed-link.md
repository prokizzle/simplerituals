# Anti-pattern: Re-sending a credential after a failed link

## The Anti-pattern
After `linkWithCredential` fails with `credential-already-in-use`, the app retries a sign-in with
the same OAuth credential the link has just presented. Here it was the last fallback in
`credentialFromError(e) ?? … ?? credential`.

## Why It Looks Reasonable
- The link failed only because an account already owns the credential. The server has just
  accepted it, so the credential looks valid.
- Falling back to it when `credentialFromError` returns nothing looks like harmless
  belt-and-braces. The old code even carried the comment "the original token may have been consumed
  by the failed link attempt", and kept the fallback anyway.
- It works for Google, because a Google id token carries no nonce.
- It works for Apple in the Auth emulator too, because the emulator accepts replays.

## What Actually Breaks
**An Apple credential, an id token plus a raw nonce, is single-use.** The link has already used it,
so a second presentation is refused with
`MISSING_OR_INVALID_NONCE : Duplicate credential received`, which JavaScript sees as
`auth/missing-or-invalid-nonce`.

**The fallback was the only path ever taken.** `@firebase/auth` 12 never asks for the IdP credential
when it links an `OAuthCredential`, so `credentialFromError` returned `null` for every returning
Apple user.

**On build 24 (2026-09-24, SIM-218), the failure cost the library a round trip:**
- The switch deleted the anonymous library, 28 documents, before its sign-in.
- The sign-in was refused, so the switch wrote the library back.
- The person saw "Sign-in failed", and nothing was reported.

## Do This Instead
- **Ask the link for the IdP credential.** Send `returnIdpCredential: true` and switch with the
  conflict's pendingToken.
- **Never hand back a nonce-bound credential that has already been presented.**
- **Prove the destination sign-in before deleting anything** (decision 029). Then even an
  unexpected refusal costs nothing.
- **Never test a credential-reuse path only against the Auth emulator.** It accepts replays and it
  never issues a pendingToken.

```typescript
// src/firebase/linkCredential.ts
export function pickSwitchCredential(
  error: AuthError,
  linkCredential: AuthCredential,
): AuthCredential | null {
  const carried = OAuthProvider.credentialFromError(error)
    ?? GoogleAuthProvider.credentialFromError(error)
    ?? pendingTokenCredential(error);
  if (carried && json(carried).pendingToken) return carried;
  if (json(linkCredential).nonce) return null;
  return carried ?? linkCredential;
}
```

## How It Is Enforced
- `src/firebase/accountLinking.sdk.test.ts` drives the real Firebase Auth SDK against a server that:
  - refuses a replayed Apple token;
  - issues a pendingToken only when the link asks for one.

  Every scenario must end with zero replays. When the fix landed, a mutation check showed this test
  fails if the nonce guard is removed or the flag is dropped.
- `src/firebase/linkCredential.test.ts` — "never hands back a nonce-bound Apple token the link
  already spent".
- `src/firebase/accountLinking.test.ts` — "does not re-send a spent Apple token when the conflict
  carries no pendingToken".
- The doc comment on `pickSwitchCredential`: "Never returns a spent token."

## Related
- [Decision: A known credential switches with the conflict's pendingToken, and the destination is proven before the source is deleted](../../decisions/029-pending-token-switch-and-proven-destination.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](../../decisions/008-durable-migration-journal-and-merge.md)
  — its credential choice is the one this file warns against
- [Pattern: Staged durable journal with restore, existing-first merge and read-back verification](../patterns/staged-migration-journal.md)

## Status
- **Created**: 2026-09-24 (Phase: Learn)
- **Status**: Active
- **Note**: Discovered from the SIM-218 production failure. The real SDK, driven through a faked
  transport, reproduced the sequence exactly.
