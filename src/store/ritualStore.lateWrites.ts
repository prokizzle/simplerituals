import type { Ritual, TimeOfDay } from '../data/rituals';
import { findRitualWindow } from './ritualStore.helpers';

/**
 * What to do with a durable write that settles after its deadline.
 *
 * A write that beat the deadline was rolled back optimistically, and the user
 * has had at least the whole timeout to act again. These two decide whether the
 * late result may still touch the state on screen: only what the rollback left
 * behind is fair game, because anything else carries a newer write of its own.
 */

function hasSameDefinition(left: Ritual, right: Ritual): boolean {
  return left.n === right.n
    && left.sub === right.sub
    && left.t === right.t
    && left.tier === right.tier;
}

export function rollbackRitualUpdate(
  rituals: Record<TimeOfDay, Ritual[]>,
  original: Ritual,
  updated: Ritual,
  sourceWindow: TimeOfDay,
  destination: TimeOfDay,
  sourceIndex: number,
): Record<TimeOfDay, Ritual[]> {
  const currentWindow = findRitualWindow(rituals, original.id);
  if (currentWindow !== destination) return rituals;
  const current = rituals[currentWindow].find((ritual) => ritual.id === original.id)!;
  if (!hasSameDefinition(current, updated)) return rituals;
  const restored = { ...original, done: current.done };
  if (sourceWindow === destination) {
    return {
      ...rituals,
      [sourceWindow]: rituals[sourceWindow].map((ritual) =>
        ritual.id === original.id ? restored : ritual),
    };
  }
  const source = [...rituals[sourceWindow]];
  source.splice(Math.min(sourceIndex, source.length), 0, restored);
  return {
    ...rituals,
    [destination]: rituals[destination].filter((ritual) => ritual.id !== original.id),
    [sourceWindow]: source,
  };
}

/**
 * Re-apply an update whose write beat its deadline and then landed anyway.
 *
 * The optimistic snapshot taken before the write is stale by the time a late
 * write settles: the user has had at least the whole timeout to add, delete or
 * reorder other rituals. Writing that snapshot back would silently discard
 * those edits, so the landed definition is folded into the CURRENT state
 * instead — the same functional-set discipline addRitual's recovery uses.
 *
 * Only what the rollback left behind is replaced. A ritual the user deleted in
 * the meantime is not resurrected, and one they edited or moved again is left
 * alone: each of those issued its own durable write, later than this one, so
 * re-applying here would move a ritual back out of the window the user just
 * chose. `original` and `rolledBackTo` are what rollbackFailedUpdate restored,
 * and they are the only state this may overwrite.
 */
export function reapplyLateRitualUpdate(
  rituals: Record<TimeOfDay, Ritual[]>,
  updated: Ritual,
  destination: TimeOfDay,
  original: Ritual,
  rolledBackTo: TimeOfDay,
): Record<TimeOfDay, Ritual[]> {
  const currentWindow = findRitualWindow(rituals, updated.id);
  if (!currentWindow) return rituals;
  const current = rituals[currentWindow].find((ritual) => ritual.id === updated.id)!;
  // Anything other than the rolled-back value is a newer user action.
  if (currentWindow !== rolledBackTo || !hasSameDefinition(current, original)) return rituals;
  // `done` is per-day state owned by the completion doc, never by the ritual
  // write, so the current value wins over whatever the snapshot carried.
  const landed = { ...updated, done: current.done };
  if (currentWindow === destination) {
    return {
      ...rituals,
      [destination]: rituals[destination].map((ritual) =>
        ritual.id === updated.id ? landed : ritual),
    };
  }
  return {
    ...rituals,
    [currentWindow]: rituals[currentWindow].filter((ritual) => ritual.id !== updated.id),
    [destination]: [...rituals[destination], landed],
  };
}
