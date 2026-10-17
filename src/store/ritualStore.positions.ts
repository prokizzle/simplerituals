import { writeRitualPositions } from '../backend/writes';
import type { TimeOfDay } from '../data/rituals';
import { reportHandledError } from '../utils/reportHandledError';
import { enqueueCompletionWrite as enqueueWrite } from './completionWriteQueue';
import type { RitualState } from './ritualStore.types';

/**
 * Rewrite a window's saved positions as 0..n-1, in the order on screen (SIM-238). Run after an
 * add, edit, delete or move, so no two rituals in a window share a position and a reload shows
 * the same order. Only `position` is written: a sibling deleted or renamed on another device is
 * never recreated or reverted.
 *
 * Best effort and never awaited by the caller: the change it follows has already landed, so a
 * failure must not roll that back or hold up its result. It shares the postpone's queue key, so
 * it reads the order only after a postpone has landed or rolled back.
 */
export async function renumberWindow(window: TimeOfDay, uid: string, get: () => RitualState): Promise<void> {
  try {
    await enqueueWrite(`${uid}_ritual-order_${window}`, async () => {
      await writeRitualPositions(get().rituals[window].map((ritual) => ritual.id), window, uid);
    });
  } catch (error) {
    reportHandledError('Renumber window failed', error, { window });
  }
}
