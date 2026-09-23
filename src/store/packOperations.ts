import { doc, setDoc, deleteDoc, type DocumentReference } from 'firebase/firestore';
import { db } from '../firebase/config';
import { Ritual, TimeOfDay } from '../data/rituals';
import { PACK_RITUALS, Pack } from '../data/packs';
import { ritualToDTO, inferTimeOfDay } from '../utils/ritualUtils';
import { WriteTimeoutError, withWriteTimeout } from './writeTimeout';

export async function executeSwitchToPack(
  pack: Pack,
  uid: string,
  currentRituals: Record<TimeOfDay, Ritual[]>,
): Promise<{ rituals: Record<TimeOfDay, Ritual[]>; activePackId: string }> {
  const packRituals = PACK_RITUALS[pack.id] ?? [];
  if (packRituals.length === 0) throw new Error(`No rituals for pack ${pack.id}`);

  const newRituals: Record<TimeOfDay, Ritual[]> = { morning: [], afternoon: [], evening: [] };
  const newIds: string[] = [];

  // Every new ritual doc this attempt has issued a write for, and the writes that
  // beat their deadline and may still commit. A failed switch leaves the old pack
  // in place, so any new ritual that landed — including ones written before the
  // failure — would show up beside it as a duplicate on the next load or retry.
  // Undoing the whole set is what keeps "failed" meaning "nothing changed".
  const issuedRefs: DocumentReference[] = [];
  const stillInFlight: Promise<unknown>[] = [];
  // Not awaited: a timed-out write has not settled by definition, and the
  // deadline exists precisely so the caller is not held for it. The deletes
  // queue behind the writes they undo and run on their own.
  const undoNewRituals = () => {
    void Promise.allSettled(stillInFlight).then(() => {
      for (const ref of issuedRefs) void deleteDoc(ref).catch(() => {});
    });
  };

  // Write new rituals FIRST — if this fails, old rituals are still intact.
  for (const pr of packRituals) {
    const id = 'x' + Math.random().toString(36).slice(2, 9);
    newIds.push(id);
    const timeOfDay = inferTimeOfDay(pr.t, pack.tone);
    const ritual: Ritual = { id, n: pr.n, sub: pr.sub, t: pr.t, tier: pr.tier, done: false };
    newRituals[timeOfDay].push(ritual);
    // Deadline every write: an offline Firestore promise never settles, and
    // switchToPack holds `isSwitching` until this returns. Without it a first
    // run offline strands the user on the onboarding Done screen forever and
    // blocks every later loadRituals for the rest of the session.
    const ritualRef = doc(db, 'users', uid, 'rituals', id);
    issuedRefs.push(ritualRef);
    const write = setDoc(
      ritualRef,
      ritualToDTO(ritual, timeOfDay, newRituals[timeOfDay].length - 1, uid),
    );
    try {
      await withWriteTimeout(write);
    } catch (error) {
      // The deadline unblocks onboarding, but the setDoc can still commit.
      // Stop before deleting the old rituals, and remove every new ritual once
      // its write settles so a retry is not writing on top of a half-applied pack.
      if (error instanceof WriteTimeoutError) stillInFlight.push(error.settled);
      undoNewRituals();
      throw error;
    }
  }

  // The profile write is part of the switch, not an afterthought: activePackId is
  // what the next load reads back. Swallowing its failure deleted the old rituals
  // and reported success while the profile still named the old pack, so the app
  // came back labelled with a set the user no longer had.
  try {
    await withWriteTimeout(
      setDoc(doc(db, 'users', uid, 'profile', 'data'), { activePackId: pack.id }, { merge: true }),
    );
  } catch (error) {
    if (error instanceof WriteTimeoutError) stillInFlight.push(error.settled);
    undoNewRituals();
    throw error;
  }

  // The old-ritual cleanup is the last step, not an optional one. fetchRituals
  // reads EVERY ritual document under the user with no pack filter, so a delete
  // dropped by a permission or network failure leaves the old pack sitting
  // beside the new one on the next load while activePackId claims the switch
  // landed — a mixed list the user cannot explain. Fire-and-forget with a
  // swallowed catch made that outcome silent; awaiting and surfacing it makes
  // the caller report a failed switch, and its retry re-reads the mixed list
  // and deletes what is left over.
  //
  // allSettled, not all: every delete is issued either way, so one rejection
  // cannot strand the rest and grow the leftovers. The new rituals are NOT
  // undone here — the pack and the profile are already durable, and deleting
  // them under an activePackId that names this pack would leave the user with
  // nothing at all.
  const staleRefs = (['morning', 'afternoon', 'evening'] as TimeOfDay[]).flatMap((timeKey) =>
    currentRituals[timeKey]
      .filter((r) => !newIds.includes(r.id))
      .map((r) => doc(db, 'users', uid, 'rituals', r.id)),
  );
  if (staleRefs.length > 0) {
    const outcomes = await withWriteTimeout(
      Promise.allSettled(staleRefs.map((ref) => deleteDoc(ref))),
    );
    const failed = outcomes.find(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );
    if (failed) throw failed.reason;
  }

  return { rituals: newRituals, activePackId: pack.id };
}
