import { Pack } from '../data/packs';
import { switchToPack as switchToPackOp } from '../backend/switchPack';
import { writeCompletion, writeRitual, writeRitualOrder, deleteRitual as deleteRitualOp } from '../backend/writes';
import { Ritual, TimeOfDay } from '../data/rituals';
import { collectCompletedIds, getTodayId, moveRitualToEnd } from '../utils/ritualUtils';
import { findRitualWindow, nextCompletionState, rollbackFailedDelete, rollbackFailedOrder } from './ritualStore.helpers';
import type { RitualState } from './ritualStore.types';
import { enqueueCompletionWrite as enqueueWrite } from './completionWriteQueue';
import { WriteTimeoutError, withWriteTimeout } from './writeTimeout';
import { reportHandledError } from '../utils/reportHandledError';
import { refreshSourceJournal } from './journalRefresh';

type GetState = () => RitualState;
type SetState = (
  partial: Partial<RitualState> | ((state: RitualState) => Partial<RitualState>),
) => void;

// A timed-out pack switch keeps running. The next switch waits for that
// attempt, including a write that commits after the deadline.
let packSwitchTail: Promise<void> = Promise.resolve();

export async function postponeRitual(id: string, get: GetState, set: SetState): Promise<boolean> {
  const { timeSegment, uid, rituals } = get();
  if (!rituals[timeSegment].some((ritual) => ritual.id === id)) return true;
  if (!uid) return false;
  let gaveUp = false;
  let applied: Ritual[] | null = null;
  let beforeOrder: Ritual[] | null = null;
  try {
    await withWriteTimeout(enqueueWrite(`${uid}_ritual-order_${timeSegment}`, async () => {
      const current = get().rituals;
      const before = current[timeSegment];
      const reordered = moveRitualToEnd(before, id);
      if (reordered === before) return;
      beforeOrder = before;
      applied = reordered;
      set({ rituals: { ...current, [timeSegment]: reordered } });
      try {
        await writeRitualOrder(reordered, timeSegment, uid);
        await refreshSourceJournal(uid, 'postpone-ritual', { timeSegment, ritualId: id });
        const committed = applied;
        if (gaveUp && committed) set((state) => rollbackFailedOrder(state, timeSegment, committed));
      } catch (error) {
        if (!gaveUp) set((state) => rollbackFailedOrder(state, timeSegment, before));
        throw error;
      }
    }));
    return true;
  } catch (error) {
    if (error instanceof WriteTimeoutError) {
      gaveUp = true;
      const previous = beforeOrder;
      if (previous) set((state) => rollbackFailedOrder(state, timeSegment, previous));
      return false;
    }
    reportHandledError('Postpone failed', error, { timeSegment });
    return false;
  }
}

export async function deleteRitual(id: string, get: GetState, set: SetState): Promise<boolean> {
  const { rituals, uid, activePackId } = get();
  const window = findRitualWindow(rituals, id);
  if (!window) return false;
  const index = rituals[window].findIndex((ritual) => ritual.id === id);
  const deletedRitual = rituals[window][index];
  const wasDone = deletedRitual.done;
  set({
    rituals: { ...rituals, [window]: rituals[window].filter((ritual) => ritual.id !== id) },
    activePackId: null,
  });
  if (!uid) {
    set((state) => rollbackFailedDelete(state, deletedRitual, window, index, activePackId));
    return false;
  }
  let gaveUp = false;
  const restore = () => set((state) => rollbackFailedDelete(state, deletedRitual, window, index, activePackId));
  try {
    await withWriteTimeout(enqueueWrite(`${uid}_ritual_${id}`, async () => {
      try {
        await deleteRitualOp(uid, id);
        await refreshSourceJournal(uid, 'delete-ritual', { ritualId: id });
        if (!gaveUp) return;
        set((state) => ({
          rituals: {
            ...state.rituals,
            [window]: state.rituals[window].filter((ritual) => ritual.id !== id),
          },
          activePackId: null,
        }));
      } catch (error) {
        if (!gaveUp) restore();
        throw error;
      }
    }));
    if (wasDone) await get().syncCompletion(window);
    return true;
  } catch (error) {
    if (error instanceof WriteTimeoutError) {
      gaveUp = true;
      restore();
      return false;
    }
    reportHandledError('Delete failed', error, { ritualId: id });
    return false;
  }
}

export async function syncRitual(
  ritual: Ritual,
  window: TimeOfDay | undefined,
  onCommittedAfterTimeout: (() => void) | undefined,
  get: GetState,
): Promise<boolean> {
  const { uid, rituals, timeSegment } = get();
  if (!uid) return false;
  const targetWindow = window ?? findRitualWindow(rituals, ritual.id) ?? timeSegment;
  const pos = rituals[targetWindow].findIndex((item) => item.id === ritual.id);
  try {
    await withWriteTimeout(enqueueWrite(`${uid}_ritual_${ritual.id}`, async () => {
      await writeRitual(ritual, targetWindow, pos >= 0 ? pos : 0, uid);
      await refreshSourceJournal(uid, 'sync-ritual', { ritualId: ritual.id, timeSegment: targetWindow });
      onCommittedAfterTimeout?.();
    }));
    return true;
  } catch (error) {
    if (!(error instanceof WriteTimeoutError)) {
      reportHandledError('Sync ritual failed', error, { ritualId: ritual.id });
    }
    return false;
  }
}

export async function syncCompletion(timeKey: TimeOfDay, get: GetState, set: SetState): Promise<void> {
  if (!get().uid) return;
  get().rolloverIfNewDay();
  const { uid, rituals } = get();
  if (!uid) return;
  const completedIds = collectCompletedIds(rituals[timeKey]);
  const todayId = getTodayId();
  set(nextCompletionState(get(), timeKey, completedIds, todayId));
  try {
    await withWriteTimeout(enqueueWrite(`${uid}_${todayId}_${timeKey}`, () => (
      writeCompletion(uid, todayId, timeKey, completedIds).then(async () => {
        await refreshSourceJournal(uid, 'sync-completion', { timeKey, todayId });
      })
    )));
    set((state) => ({
      completionSyncError: state.completionSyncError === timeKey ? null : state.completionSyncError,
    }));
  } catch (error) {
    if (error instanceof WriteTimeoutError) {
      set({ completionSyncError: timeKey });
      void error.settled.then(
        () => set((state) => ({
          completionSyncError: state.completionSyncError === timeKey ? null : state.completionSyncError,
        })),
        (late) => {
          reportHandledError('Sync completion failed', late, { timeKey });
          set({ completionSyncError: timeKey });
        },
      );
      return;
    }
    reportHandledError('Sync completion failed', error, { timeKey });
    set({ completionSyncError: timeKey });
  }
}

/**
 * Apply a pack. Resolves true only when the switch is known to have landed.
 *
 * The result is not decoration: OnboardingView awaits this and then marks
 * onboarding complete for good. A swallowed failure there leaves a first-run
 * user with no rituals and no way back to the pack step.
 */
export async function switchToPack(pack: Pack, get: GetState, set: SetState): Promise<boolean> {
  const { uid, isSwitching } = get();
  if (!uid || isSwitching) return false;
  const previous = packSwitchTail;
  let releaseTail!: () => void;
  packSwitchTail = new Promise<void>((resolve) => { releaseTail = resolve; });
  set({ isSwitching: true });
  // `rituals` is read after the previous attempt settles, not captured here.
  // A timed-out switch keeps running while `finally` clears `isSwitching`, so a
  // retry starting from the call-time snapshot would delete only the pre-switch
  // rituals and orphan the documents the first attempt had already written.
  const run = previous.then(() => switchToPackOp(pack, uid, get().rituals));
  try {
    const result = await withWriteTimeout(run);
    set(result);
    await refreshSourceJournal(uid, 'switch-pack', { packId: pack.id });
    releaseTail();
    return true;
  } catch (error) {
    if (!(error instanceof WriteTimeoutError)) {
      reportHandledError('Pack switch failed', error);
      releaseTail();
      return false;
    }
    void error.settled.then(
      (result) => {
        if (result && typeof result === 'object' && 'rituals' in result) {
          set(result as { rituals: Record<TimeOfDay, Ritual[]>; activePackId: string });
          void refreshSourceJournal(uid, 'switch-pack-late', { packId: pack.id });
        }
      },
      (late) => reportHandledError('Pack switch failed', late),
    ).finally(() => releaseTail());
    // A deadline is not a confirmation. The write may still commit, but the pack
    // operation rolls its own writes back when it gives up, so the honest answer
    // to "did the switch land?" is no.
    return false;
  } finally {
    set({ isSwitching: false });
  }
}
