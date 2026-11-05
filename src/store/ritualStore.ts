import { create } from 'zustand';
import { ensureAuth } from '../backend/auth';
import { Ritual, TimeOfDay, windowForClock } from '../data/rituals';
import { loadRituals, loadCompletions } from '../backend/reads';
import { collectCompletedIds, flipRitualDone, getTodayId, postponeWithinTier, ritualToDTO, applyCompletions } from '../utils/ritualUtils';
import { clearedDayState, prepareRitualUpdate, rollbackFailedAdd, rollbackFailedUpdate } from './ritualStore.helpers';
import { reapplyLateRitualUpdate } from './ritualStore.lateWrites';
import type { RitualState } from './ritualStore.types';
import { isAllClear, playToggleHaptic } from '../haptics/ritualHaptics';
import { countDone } from './ritualSelectors';
import { track } from '../analytics/analytics';
import { maybeRequestReview } from '../review/reviewPrompt';
import { keptStats } from '../utils/statsUtils';
import {
  deleteRitual as deleteRitualWrite,
  postponeRitual as postponeRitualWrite,
  switchToPack as switchToPackWrite,
  syncRitual as syncRitualWrite,
} from './ritualStore.deadlines';
import { renumberWindow } from './ritualStore.positions';
import { completionClock, overlayChanges, recordCompletionChange, retryCompletionChanges } from './completionOps';
import { completionStateFor, completionsWithToday } from './ritualStore.helpers';

const EMPTY_RITUALS = (): Record<TimeOfDay, Ritual[]> => ({ morning: [], afternoon: [], evening: [] });

export type { RitualState } from './ritualStore.types';
export { getTodayId, ritualToDTO, flipRitualDone, postponeWithinTier, collectCompletedIds };

export const useRitualStore = create<RitualState>((set, get) => ({
  uid: null,
  isAuthenticated: false,
  isLoading: true,
  rituals: EMPTY_RITUALS(),
  completions: {},
  todayCompleted: { morning: [], afternoon: [], evening: [] },
  completionOps: [],
  timeSegment: windowForClock(new Date()),
  activePackId: 'slow',
  completionSyncError: null,
  isSwitching: false,
  addsInFlight: 0,
  completionsDay: null,
  error: null,

  initialize: async () => {
    try {
      // Today opens on the window matching the clock (SIM-238); the person can still switch.
      set({ isLoading: true, error: null, timeSegment: windowForClock(new Date()) });
      const uid = await ensureAuth();
      // After an account switch, a failed tap from the previous account cannot be retried here.
      set({ uid, isAuthenticated: true, ...completionStateFor(get().completionOps, uid) });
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
    const flipped = updated.find((ritual) => ritual.id === id);
    if (!flipped) return;
    set({ rituals: { ...rituals, [timeSegment]: updated } });
    playToggleHaptic(before, updated);
    // The part of the day, the tier and how many are now done there; never which ritual (decision 035).
    if (flipped.done) track('ritual_completed', { window: timeSegment, tier: flipped.tier, count: countDone(updated) });
    else track('ritual_uncompleted', { window: timeSegment });
    const cleared = !isAllClear(before) && isAllClear(updated);
    // `done` is per-day state; persist it only to the completion doc, never to
    // the durable ritual document. The write carries this one tap, not the window's set.
    void recordCompletionChange(timeSegment, id, flipped.done ? 'add' : 'remove', get, set).then((saved) => {
      // Only an all-clear that actually saved earns the rating ask (SIM-187).
      if (!cleared || !saved) return;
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
      addsInFlight: get().addsInFlight + 1,
    });
    const settled = (state: RitualState): number => Math.max(0, state.addsInFlight - 1);
    let gaveUp = false;
    let saved: boolean;
    try {
      saved = !!uid && await get().syncRitual(newRitual, targetWindow, () => {
        if (!gaveUp) return;
        // A write that gave up but committed later is a saved add too (Sentry on #1390).
        track('ritual_added', { window: targetWindow, tier: newRitual.tier, source: 'custom' });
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
    } catch (error) {
      set((state) => ({ addsInFlight: settled(state) }));
      throw error;
    }
    if (saved) {
      set((state) => ({ addsInFlight: settled(state) }));
      // Only a ritual that saved counts; the name stays on the device (decision 035).
      track('ritual_added', { window: targetWindow, tier: newRitual.tier, source: 'custom' });
      return true;
    }
    gaveUp = true;
    // One update: the rollback and the settled count land together, so nothing reads the unsaved
    // ritual as kept in between.
    set((state) => ({ ...rollbackFailedAdd(state, newRitual.id, targetWindow, activePackId), addsInFlight: settled(state) }));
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
      // Committed after its deadline: a saved edit, reported as one (Sentry on #1390).
      track('ritual_edited', { window: destination, tier: updated.tier });
      if (sourceWindow !== destination) track('ritual_moved', { from_window: sourceWindow, to_window: destination });
    });
    if (!saved) {
      gaveUp = true;
      set((state) => rollbackFailedUpdate(state, update, activePackId));
      return false;
    }
    track('ritual_edited', { window: destination, tier: updated.tier });
    if (sourceWindow !== destination) track('ritual_moved', { from_window: sourceWindow, to_window: destination });
    if (sourceWindow !== destination && uid) void renumberWindow(sourceWindow, uid, get);
    if (updated.done && sourceWindow !== destination) {
      await Promise.all([
        recordCompletionChange(sourceWindow, id, 'remove', get, set),
        recordCompletionChange(destination, id, 'add', get, set),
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
    const startedAt = completionClock();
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
    // rolloverIfNewDay can tell when it has gone stale. Taps the read could not have seen stay shown.
    const today = getTodayId();
    const shown = overlayChanges(result.today, get().completionOps, uid, today, startedAt);
    set({ completions: completionsWithToday(result.byDate, shown, today), todayCompleted: shown, completionsDay: today });
  },

  retryCompletions: () => retryCompletionChanges(get, set),

  switchToPack: (pack) => switchToPackWrite(pack, get, set),
}));
