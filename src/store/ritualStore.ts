import { create } from 'zustand';
import { ensureAuth } from '../backend/auth';
import { Ritual, TimeOfDay } from '../data/rituals';
import { loadRituals, loadCompletions } from '../backend/reads';
import { collectCompletedIds, flipRitualDone, getTodayId, moveRitualToEnd, ritualToDTO, applyCompletions } from '../utils/ritualUtils';
import { clearedDayState, prepareRitualUpdate, rollbackFailedAdd, rollbackFailedUpdate } from './ritualStore.helpers';
import { reapplyLateRitualUpdate } from './ritualStore.lateWrites';
import type { RitualState } from './ritualStore.types';
import { reportHandledError } from '../utils/reportHandledError';
import { isAllClear, playToggleHaptic } from '../haptics/ritualHaptics';
import { maybeRequestReview } from '../review/reviewPrompt';
import { keptStats } from '../utils/statsUtils';
import {
  deleteRitual as deleteRitualWrite,
  postponeRitual as postponeRitualWrite,
  switchToPack as switchToPackWrite,
  syncCompletion as syncCompletionWrite,
  syncRitual as syncRitualWrite,
} from './ritualStore.deadlines';

const EMPTY_RITUALS = (): Record<TimeOfDay, Ritual[]> => ({ morning: [], afternoon: [], evening: [] });

export type { RitualState } from './ritualStore.types';
export { getTodayId, ritualToDTO, flipRitualDone, moveRitualToEnd, collectCompletedIds };

export const useRitualStore = create<RitualState>((set, get) => ({
  uid: null,
  isAuthenticated: false,
  isLoading: true,
  rituals: EMPTY_RITUALS(),
  completions: {},
  todayCompleted: { morning: [], afternoon: [], evening: [] },
  timeSegment: 'morning',
  activePackId: 'slow',
  completionSyncError: null,
  isSwitching: false,
  completionsDay: null,
  error: null,

  initialize: async () => {
    try {
      set({ isLoading: true, error: null });
      const uid = await ensureAuth();
      set({ uid, isAuthenticated: true });
      // Completions first so loadRituals overlays today's done flags in one pass
      // (no flash of all-unchecked rituals; no late overlay clobbering a toggle).
      await get().loadCompletions();
      await get().loadRituals();
    } catch (e) {
      set({ error: String(e), isLoading: false });
    }
  },

  setTimeSegment: (segment) => set({ timeSegment: segment }),

  // `done` is per-day state derived from today's completion doc. When the app
  // sits open across local midnight, that overlay is stale: every ritual still
  // carries yesterday's flag. Drop them before anything reads or writes today's
  // doc, otherwise yesterday's completed set gets recorded as today's.
  rolloverIfNewDay: () => {
    const { completionsDay, rituals } = get();
    const today = getTodayId();
    if (!completionsDay || completionsDay === today) return false;
    set(clearedDayState(rituals, today));
    return true;
  },

  toggleRitual: (id) => {
    get().rolloverIfNewDay();
    const { rituals, timeSegment } = get();
    const before = rituals[timeSegment];
    const updated = flipRitualDone(before, id);
    set({ rituals: { ...rituals, [timeSegment]: updated } });
    playToggleHaptic(before, updated);
    const cleared = !isAllClear(before) && isAllClear(updated);
    // `done` is per-day state; persist it only to the completion doc, never to
    // the durable ritual document.
    void get().syncCompletion(timeSegment).then(() => {
      // Only an all-clear that actually saved earns the rating ask (SIM-187).
      if (!cleared || get().completionSyncError === timeSegment) return;
      void maybeRequestReview(keptStats(get().completions, getTodayId()).keptDays);
    });
  },

  postponeRitual: (id) => postponeRitualWrite(id, get, set),

  addRitual: async (ritual, window) => {
    const { rituals, timeSegment, uid, activePackId } = get();
    const targetWindow = window ?? timeSegment;
    const newRitual: Ritual = {
      ...ritual,
      id: 'x' + Math.random().toString(36).slice(2, 7),
    };
    set({
      rituals: {
        ...rituals,
        [targetWindow]: [...rituals[targetWindow], newRitual],
      },
      activePackId: null,
    });
    let gaveUp = false;
    const saved = !!uid && await get().syncRitual(newRitual, targetWindow, () => {
      if (!gaveUp) return;
      set((state) => ({
        rituals: {
          ...state.rituals,
          [targetWindow]: state.rituals[targetWindow].some((item) => item.id === newRitual.id)
            ? state.rituals[targetWindow]
            : [...state.rituals[targetWindow], newRitual],
        },
        activePackId: null,
      }));
    });
    if (saved) return true;
    gaveUp = true;
    set((state) => rollbackFailedAdd(state, newRitual.id, targetWindow, activePackId));
    return false;
  },

  updateRitual: async (id, changes, targetWindow) => {
    const { rituals, uid, activePackId } = get();
    const update = prepareRitualUpdate(rituals, id, changes, targetWindow);
    if (!update) return false;
    const { destination, nextRituals, sourceWindow, updated } = update;
    set({ rituals: nextRituals, activePackId: null });
    let gaveUp = false;
    const saved = !!uid && await get().syncRitual(updated, destination, () => {
      if (!gaveUp) return;
      set((state) => ({
        rituals: reapplyLateRitualUpdate(
          state.rituals,
          updated,
          destination,
          update.original,
          update.sourceWindow,
        ),
        activePackId: null,
      }));
    });
    if (!saved) {
      gaveUp = true;
      set((state) => rollbackFailedUpdate(state, update, activePackId));
      return false;
    }
    if (updated.done && sourceWindow !== destination) {
      await Promise.all([
        get().syncCompletion(sourceWindow),
        get().syncCompletion(destination),
      ]);
    }
    return true;
  },

  deleteRitual: (id) => deleteRitualWrite(id, get, set),

  loadRituals: async () => {
    const { uid, isSwitching } = get();
    if (!uid || isSwitching) return;
    set({ isLoading: true });
    try {
      const result = await loadRituals(uid);
      // An account switch can rebind the store to a different uid while this
      // read is in the air. Committing it then would paint the source account's
      // rituals over the destination's. The destination's own read owns the
      // state from that moment, including `isLoading` and `error`.
      if (get().uid !== uid) return;
      // Overlay today's completions so `done` reflects today only.
      const rituals = applyCompletions(result.rituals, get().todayCompleted);
      set({ rituals, activePackId: result.activePackId, isLoading: false, error: null });
    } catch (e) {
      if (get().uid !== uid) return;
      set({ error: String(e), isLoading: false });
    }
  },

  syncRitual: (ritual, window, onCommittedAfterTimeout) => (
    syncRitualWrite(ritual, window, onCommittedAfterTimeout, get)
  ),

  loadCompletions: async () => {
    const { uid } = get();
    if (!uid) return;
    let result: Awaited<ReturnType<typeof loadCompletions>>;
    try {
      result = await loadCompletions(uid);
    } catch (e) {
      // Same race as loadRituals: once the store has been rebound to another
      // account, a read issued for the old uid speaks for nobody. Neither its
      // data nor its failure belongs to the account now on screen.
      if (get().uid !== uid) return;
      throw e;
    }
    if (get().uid !== uid) return;
    // Store only; loadRituals performs the single overlay onto rituals.
    // completionsDay stamps which day that overlay describes, so a later
    // rolloverIfNewDay can tell when it has gone stale.
    set({ completions: result.byDate, todayCompleted: result.today, completionsDay: getTodayId() });
  },

  syncCompletion: (timeKey) => syncCompletionWrite(timeKey, get, set),

  switchToPack: (pack) => switchToPackWrite(pack, get, set),
}));

/**
 * Foreground refresh for an app resumed on a later day.
 *
 * `rolloverIfNewDay` drops the stale per-day overlay AND stamps `completionsDay`
 * with today, which declares the cleared overlay authoritative. If the reload
 * that is supposed to replace it then fails, leaving that stamp in place means no
 * later foreground ever rolls over again — the app keeps an empty completion set
 * it never verified, and the next toggle writes it over the server's today
 * document. Putting the stale stamp back costs one extra clear on the next
 * foreground and buys an unlimited number of retries.
 */
export async function refreshAfterRollover(): Promise<void> {
  const staleDay = useRitualStore.getState().completionsDay;
  if (!useRitualStore.getState().rolloverIfNewDay()) return;
  try {
    // loadCompletions only refreshes the completion maps; loadRituals owns the
    // single overlay onto `rituals`. Both must run or the two halves disagree.
    await useRitualStore.getState().loadCompletions();
  } catch (e) {
    useRitualStore.setState({ completionsDay: staleDay });
    reportHandledError('Completion reload after day rollover failed', e);
    return;
  }
  // loadRituals reports its own failures through `error`; it never rejects.
  await useRitualStore.getState().loadRituals();
}
