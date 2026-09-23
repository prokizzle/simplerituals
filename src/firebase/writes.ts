import { doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db } from './config';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { ritualToDTO } from '../utils/ritualUtils';

// Firebase write ops extracted verbatim from the inline Firestore calls that
// lived in ritualStore.ts / packOperations.ts. Behavior is byte-identical so the
// flag-off path (and the existing store tests) stay green.

/**
 * The setDoc-or-deleteDoc completion body from ritualStore.syncCompletion.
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
