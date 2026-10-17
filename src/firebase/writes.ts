import { arrayRemove, arrayUnion, doc, setDoc, deleteDoc, writeBatch, runTransaction } from 'firebase/firestore';
import { db } from './config';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { ritualToDTO } from '../utils/ritualUtils';
import type { CompletionChange } from '../data/completionOp';

// Firebase write ops extracted verbatim from the inline Firestore calls that
// lived in ritualStore.ts / packOperations.ts. Behavior is byte-identical so the
// flag-off path (and the existing store tests) stay green.

/**
 * Write a whole completion set (the account merge copies sets); a tap never uses it.
 * Writes the completion doc when there is something to record, otherwise deletes
 * it so an emptied window reverts to no-record (never a false 'missed').
 */
export async function writeCompletionFirebase(
  uid: string,
  dateId: string,
  timeOfDay: TimeOfDay,
  completedIds: string[],
): Promise<void> {
  const ref = doc(db, 'users', uid, 'completions', `${dateId}_${timeOfDay}`);
  await (completedIds.length > 0
    ? setDoc(ref, { dateId, completedIds, timeOfDay, uid })
    : deleteDoc(ref));
}

/** The setDoc(...rituals/id, ritualToDTO(...)) body from ritualStore.syncRitual. */
export async function writeRitualFirebase(
  ritual: Ritual,
  timeOfDay: TimeOfDay,
  position: number,
  uid: string,
): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'rituals', ritual.id), ritualToDTO(ritual, timeOfDay, position, uid));
}

/** The deleteDoc(...rituals/id) body from ritualStore.deleteRitual. */
export async function deleteRitualFirebase(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'rituals', id));
}

/** Persist a complete window order atomically so positions cannot split. */
export async function writeRitualOrderFirebase(
  rituals: Ritual[],
  timeOfDay: TimeOfDay,
  uid: string,
): Promise<void> {
  const batch = writeBatch(db);
  rituals.forEach((ritual, position) => {
    batch.set(
      doc(db, 'users', uid, 'rituals', ritual.id),
      ritualToDTO(ritual, timeOfDay, position, uid),
    );
  });
  await batch.commit();
}

/**
 * Renumber a window: set only `position` on each ritual, 0..n-1, in one transaction (SIM-238).
 * `update` never creates a document and never touches title or tier, and a ritual is renumbered
 * only while the server still has it in `window`: one deleted, or moved to another window on
 * another device, keeps what that device gave it instead of colliding there (#1064).
 */
export async function writeRitualPositionsFirebase(ids: string[], window: TimeOfDay, uid: string): Promise<void> {
  if (ids.length === 0) return;
  const refs = ids.map((id) => doc(db, 'users', uid, 'rituals', id));
  await runTransaction(db, async (tx) => {
    // Every read before any write, as a Firestore transaction requires.
    const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
    snapshots.forEach((snapshot, position) => {
      if (snapshot.exists() && snapshot.data().timeOfDay === window) tx.update(refs[position], { position });
    });
  });
}

/**
 * Apply one completion tap to its day's window doc (SIM-238). An add is a blind arrayUnion merge, so
 * it needs no read and keeps every id another device wrote. A remove runs in a transaction, because
 * only the server can tell whether it empties the doc: an emptied window deletes its doc, as
 * writeCompletionFirebase does, never a false 'missed'.
 */
export async function applyCompletionChangeFirebase(change: CompletionChange): Promise<void> {
  const { uid, dayId, window, ritualId, kind } = change;
  const ref = doc(db, 'users', uid, 'completions', `${dayId}_${window}`);
  if (kind === 'add') {
    await setDoc(ref, { dateId: dayId, timeOfDay: window, uid, completedIds: arrayUnion(ritualId) }, { merge: true });
    return;
  }
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) return;
    const remote = (snapshot.data().completedIds as string[] | undefined) ?? [];
    if (!remote.includes(ritualId)) return;
    if (remote.every((id) => id === ritualId)) tx.delete(ref);
    else tx.update(ref, { completedIds: arrayRemove(ritualId) });
  });
}
