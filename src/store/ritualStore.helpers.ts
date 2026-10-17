import type { Ritual, TimeOfDay } from '../data/rituals';
import type { CompletionStatus } from '../utils/dateUtils';
import type { QueuedChange, RitualChanges, RitualState } from './ritualStore.types';
import { rollbackRitualUpdate } from './ritualStore.lateWrites';

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

export function findRitualWindow(
  rituals: Record<TimeOfDay, Ritual[]>,
  id: string,
): TimeOfDay | undefined {
  return WINDOWS.find((window) => rituals[window].some((ritual) => ritual.id === id));
}

/** Undo an optimistic insert whose write never landed. */
export function rollbackFailedAdd(
  state: RitualState,
  ritualId: string,
  window: TimeOfDay,
  previousPackId: string | null,
): Pick<RitualState, 'rituals' | 'activePackId'> {
  return {
    rituals: {
      ...state.rituals,
      [window]: state.rituals[window].filter((ritual) => ritual.id !== ritualId),
    },
    activePackId: previousPackId,
  };
}

const NO_COMPLETIONS = (): Record<TimeOfDay, string[]> => ({ morning: [], afternoon: [], evening: [] });

/**
 * State for a day the store has not seen yet: every per-day `done` flag cleared
 * and today's completed set emptied, stamped with the new day id. The durable
 * ritual definitions are untouched — only the overlay resets.
 */
export function clearedDayState(
  rituals: Record<TimeOfDay, Ritual[]>,
  today: string,
): Pick<RitualState, 'rituals' | 'todayCompleted' | 'completionsDay'> {
  const cleared = WINDOWS.reduce((acc, window) => {
    acc[window] = rituals[window].map((ritual) => (ritual.done ? { ...ritual, done: false } : ritual));
    return acc;
  }, {} as Record<TimeOfDay, Ritual[]>);
  return { rituals: cleared, todayCompleted: NO_COMPLETIONS(), completionsDay: today };
}

/**
 * Derived completion state for one window's new completed set. A day counts as
 * 'kept' when any window recorded something, and drops out of the map entirely
 * when none did — never a false 'missed'.
 */
export function nextCompletionState(
  state: Pick<RitualState, 'todayCompleted' | 'completions'>,
  timeKey: TimeOfDay,
  completedIds: string[],
  today: string,
): Pick<RitualState, 'todayCompleted' | 'completions'> {
  const todayCompleted = { ...state.todayCompleted, [timeKey]: completedIds };
  const completions = { ...state.completions };
  delete completions[today];
  if (WINDOWS.some((window) => (todayCompleted[window] ?? []).length > 0)) {
    completions[today] = 'kept';
  }
  return { todayCompleted, completions };
}

/** The day map from a read, with today 'kept' exactly when a window shows a completion. */
export function completionsWithToday(
  byDate: Record<string, CompletionStatus>,
  shown: Record<TimeOfDay, string[]>,
  today: string,
): Record<string, CompletionStatus> {
  const completions = { ...byDate };
  delete completions[today];
  if (WINDOWS.some((window) => shown[window].length > 0)) completions[today] = 'kept';
  return completions;
}

/**
 * The tap queue for the account the store is being bound to. Another account's taps cannot be sent
 * from here, so they go, and the retry banner shows only this account's failures.
 */
export function completionStateFor(
  ops: readonly QueuedChange[],
  uid: string,
): Pick<RitualState, 'completionOps' | 'completionSyncError'> {
  const completionOps = ops.filter((op) => op.uid === uid);
  const failed = completionOps.find((op) => op.status === 'failed' || op.status === 'late');
  return { completionOps, completionSyncError: failed?.window ?? null };
}

export function prepareRitualUpdate(
  rituals: Record<TimeOfDay, Ritual[]>,
  id: string,
  changes: RitualChanges,
  targetWindow?: TimeOfDay,
) {
  const sourceWindow = findRitualWindow(rituals, id);
  if (!sourceWindow) return null;
  const destination = targetWindow ?? sourceWindow;
  const current = rituals[sourceWindow].find((ritual) => ritual.id === id)!;
  const sourceIndex = rituals[sourceWindow].findIndex((ritual) => ritual.id === id);
  const updated = { ...current, ...changes };
  const nextRituals = sourceWindow === destination
    ? {
        ...rituals,
        [sourceWindow]: rituals[sourceWindow].map((ritual) =>
          ritual.id === id ? updated : ritual),
      }
    : {
        ...rituals,
        [sourceWindow]: rituals[sourceWindow].filter((ritual) => ritual.id !== id),
        [destination]: [...rituals[destination], updated],
      };
  return {
    destination,
    nextRituals,
    original: current,
    sourceIndex,
    sourceWindow,
    updated,
  };
}

export function restoreDeletedRitual(
  rituals: Record<TimeOfDay, Ritual[]>,
  ritual: Ritual,
  window: TimeOfDay,
  index: number,
): Record<TimeOfDay, Ritual[]> {
  if (findRitualWindow(rituals, ritual.id)) return rituals;
  const restored = [...rituals[window]];
  restored.splice(Math.min(index, restored.length), 0, ritual);
  return { ...rituals, [window]: restored };
}

type RollbackState = Pick<RitualState, 'activePackId' | 'rituals'>;
type PreparedRitualUpdate = NonNullable<ReturnType<typeof prepareRitualUpdate>>;

function restoreActivePackId(state: RollbackState, previous: string | null) {
  return state.activePackId === null ? previous : state.activePackId;
}

export function rollbackFailedUpdate(
  state: RollbackState,
  update: PreparedRitualUpdate,
  activePackId: string | null,
): RollbackState {
  const { original, updated, sourceWindow, destination, sourceIndex } = update;
  return {
    rituals: rollbackRitualUpdate(
      state.rituals,
      original,
      updated,
      sourceWindow,
      destination,
      sourceIndex,
    ),
    activePackId: restoreActivePackId(state, activePackId),
  };
}

export function rollbackFailedOrder(
  state: RollbackState,
  window: TimeOfDay,
  previous: Ritual[],
): Pick<RitualState, 'rituals'> {
  const current = new Map(state.rituals[window].map((ritual) => [ritual.id, ritual]));
  const previousIds = new Set(previous.map((ritual) => ritual.id));
  return {
    rituals: {
      ...state.rituals,
      [window]: [
        ...previous.flatMap((ritual) => current.get(ritual.id) ?? []),
        ...state.rituals[window].filter((ritual) => !previousIds.has(ritual.id)),
      ],
    },
  };
}

export function rollbackFailedDelete(
  state: RollbackState,
  ritual: Ritual,
  window: TimeOfDay,
  index: number,
  activePackId: string | null,
): RollbackState {
  return {
    rituals: restoreDeletedRitual(state.rituals, ritual, window, index),
    activePackId: restoreActivePackId(state, activePackId),
  };
}
