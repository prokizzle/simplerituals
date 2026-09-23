# Pattern: Ordered destructive flow with injected side effects and a re-entrancy guard

## Description

A destructive multi-step flow expressed as one function that owns the ordering and nothing else.
Every effect is passed in, every transition is reported through an optional stage callback, and a
failure emits a terminal stage before rethrowing so no caller can mistake a partial run for
success.

The calling hook guards it twice — a ref that blocks a concurrent second run, and a stage value
that makes stale callbacks from a dismissed provider sheet no-ops — and treats the providers' shared
cancellation code as a silent no-op.

## When to Use

Any irreversible sequence where the ordering itself is the invariant worth testing, and any
irreversible action reachable from a button that can be double-tapped or driven by a sheet callback
that may fire late or twice.

Reach for it as soon as "step N must not run if step N-1 failed" matters.

## Pattern

Define a `Steps` interface holding the subject plus one function per side effect. Implement the
sequence with plain `await`s in the required order, emitting `onStage?.(…)` before each. Wrap the
body in try/catch, emit `'failed'`, rethrow.

Tests then assert ordering and non-execution by mocking the injected functions, with no backend
mocking at all.

In the hook: `const running = useRef(false)` checked and set at the top and released in `finally`;
a separate `stage` gating the entry points; re-verify the subject at the moment of execution rather
than when the button rendered; check the cancellation code before any alert and always clear busy
state before returning.

## Example

```typescript
// src/firebase/accountDeletion.ts
interface AccountDeletionSteps {
  user: User;
  googleIdToken?: string;
  revokeApple?: (authorizationCode: string, user: User) => Promise<void>;
  deleteData: (uid: string) => Promise<void>;
  deleteAuthUser: (user: User) => Promise<void>;
  clearLocalData: () => Promise<void>;
  onStage?: (stage: DeletionStage) => void;
}

export async function runAccountDeletion(steps: AccountDeletionSteps): Promise<void> {
  try {
    await reauthenticate(steps, accountProvider(steps.user));
    steps.onStage?.('deleting-data');
    await steps.deleteData(steps.user.uid);
    steps.onStage?.('deleting-auth');
    await steps.deleteAuthUser(steps.user);
    steps.onStage?.('clearing-local');
    await steps.clearLocalData();
    steps.onStage?.('succeeded');
  } catch (error) {
    steps.onStage?.('failed');
    throw error;
  }
}

// src/components/settings/useDeleteData.ts
  const [stage, setStage] = useState<DeleteStage>('idle');
  const deleting = useRef(false);

  const runDelete = useCallback(async (googleIdToken?: string) => {
    if (deleting.current) return;
    const user = auth.currentUser;
    const uid = useRitualStore.getState().uid;
    if (!user || !uid || user.uid !== uid) {
      Alert.alert('Not signed in', 'Could not verify your account. Please try again.');
      setStage('idle');
      return;
    }
    deleting.current = true;
    try {
      await runAccountDeletion({
        user,
        googleIdToken,
        revokeApple: revokeAppleAuthorizationCode,
        deleteData: deleteAllUserData,
        deleteAuthUser,
        clearLocalData: async () => {
          await cancelAllReminders();
          await AsyncStorage.clear();
          resetStore();
        },
        onStage: setStage,
      });
      Alert.alert('Account deleted', 'Your rituals, history, and account have been removed.');
      setStage('idle');
    } catch (error) {
      setStage('idle');
      if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return;
      Alert.alert(
        'Deletion incomplete',
        'Your account was not fully deleted. Check your connection and try again.',
      );
    } finally {
      deleting.current = false;
    }
  }, []);

  return {
    busy: stage !== 'idle' && stage !== 'awaiting-google',
    confirmDelete,
    googleReauthVisible: stage === 'awaiting-google',
    continueWithGoogle: (idToken) => {
      if (stage === 'awaiting-google') void runDelete(idToken);
    },
    cancelGoogle: () => setStage('idle'),
    handleGoogleError,
  };

// src/auth/useAccountSignIn.ts — the same cancellation code, shared handler
// Both providers report a user-dismissed prompt with this code (Apple's native
// sheet and expo-auth-session's Google cancel) — never surfaced as an error.
const SIGN_IN_CANCELLED = 'ERR_REQUEST_CANCELED';
```

## Files Using This Pattern

- `src/firebase/accountDeletion.ts` — the `Steps` interface, the ordered sequence, the
  `'failed'`-then-rethrow contract, and `accountProvider` which throws for an unsupported provider.
- `src/firebase/accountDeletion.test.ts` — asserts ordering and non-execution purely through the
  injected functions; no Firestore or auth mocking needed.
- `src/components/settings/useDeleteData.ts` — the double guard (`deleting` ref plus `stage`), the
  re-verified subject, and the quiet cancellation branch.
- `src/components/settings/useDeleteData.test.ts` — drives the confirmation dialog's Delete button
  out of the mocked `Alert` call arguments.
- `src/components/SettingsView.tsx` — renders the destructive row and the Google reauth sheet from
  the hook's flat return.
- `src/auth/useAccountSignIn.ts` — the shared cancellation constant and the busy-state contract the
  provider buttons drive.
- `src/auth/useGoogleSignIn.ts` — reports outcome/error rather than the parent reaching into it.
- `src/firebase/appleRevocation.ts` — the injected `revokeApple` effect, kept out of the sequence.

## Related

- [Account deletion as an ordered state machine with injected side effects](../../decisions/009-provider-aware-deletion-state-machine.md)
- [Apple token revocation runs on a server endpoint, never in the client](../../decisions/010-server-side-apple-token-revocation.md)
- [Permanent account deletion](../../intent/feature-permanent-account-deletion.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
