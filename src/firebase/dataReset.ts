import { collection, getDocsFromServer, deleteDoc, doc } from 'firebase/firestore';
import { deleteUser, type User } from 'firebase/auth';
import { db, auth } from './config';

/**
 * Every `users/{uid}` subcollection a deletion request has to empty.
 *
 * The first three are what this app writes. `installations` is the per-device
 * push registration (`users/{uid}/installations/{installationId}`, written and
 * fanned out by the Cloud Functions in feeling-mindful/feeling-mindful-backend) — SimpleRituals
 * schedules its reminders locally through expo-notifications and never creates
 * one, but this app shares the goodparts-prod project, so a person who signed
 * in with the same Apple or Google identity on both apps has that document
 * under the very uid being deleted. Leaving it meant an account-deletion
 * request left a live FCM token behind after `deleteUser` had already removed
 * the account it belonged to. Enumerating a subcollection that does not exist
 * returns an empty snapshot, so listing it costs one read and nothing else.
 *
 * The remaining namespaces under `users/{uid}` — insights, rateLimits,
 * rcWebhookEvents, digest and digests — are Admin-SDK only: firestore.rules
 * refuses a client delete outright, so they cannot be added here and need a
 * server-side deletion path instead.
 */
const SUBCOLLECTIONS = ['rituals', 'completions', 'profile', 'installations'];

/**
 * Delete every document the app stores for this user.
 *
 * Enumerates from the server: offline, getDocs answers from the in-memory
 * cache, usually empty, so the delete would report success and leave the data.
 */
export async function deleteAllUserData(uid: string): Promise<void> {
  let firstFailure: PromiseRejectedResult | undefined;
  for (const sub of SUBCOLLECTIONS) {
    const snap = await getDocsFromServer(collection(db, 'users', uid, sub));
    // allSettled, not all: one rejected delete must not stop the later
    // subcollections, or a retry starts from a half-cleared account.
    const outcomes = await Promise.allSettled(
      snap.docs.map((d) => deleteDoc(doc(db, 'users', uid, sub, d.id))),
    );
    const failed = outcomes.find(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );
    if (!firstFailure && failed) firstFailure = failed;
  }
  if (firstFailure) throw firstFailure.reason;
}

export async function deleteAuthUser(user: User): Promise<void> {
  await deleteUser(user);
}

/** Delete the user's data and Firebase Authentication account. */
export async function deleteAccount(uid: string): Promise<void> {
  const user = auth?.currentUser;
  if (!user || user.uid !== uid) throw new Error('Authenticated user does not match deletion request');
  await deleteAllUserData(uid);
  await deleteAuthUser(user);
}
