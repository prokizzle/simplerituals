import { loadCompletions } from '../backend/reads';
import { windowForClock } from '../data/rituals';
import { applyCompletions, getTodayId } from '../utils/ritualUtils';
import { isOfflineRead } from '../utils/offlineRead';
import { reportHandledError } from '../utils/reportHandledError';
import { completionClock, overlayChanges, pruneChanges, retryCompletionChanges } from './completionOps';
import { useRitualStore } from './ritualStore';
import { completionsWithToday } from './ritualStore.helpers';

type RemoteCompletions = Awaited<ReturnType<typeof loadCompletions>>;

// Foreground reads in start order. Two can overlap (a quick background and return), and the older
// one can resolve last; its snapshot must not replace what a newer read already applied (#1064).
let readsStarted = 0;
let newestApplied = 0;
const nextReadId = () => {
  readsStarted += 1;
  return readsStarted;
};

/**
 * Foreground refresh (SIM-238). A later day rolls over as before and opens on the window that
 * matches the clock. The same day re-reads today's completions, so a ritual completed on another
 * device stops being NEXT here. Either way the server's sets are adopted, this device's taps that
 * the read could not have seen are laid over them, and a tap that failed is sent again.
 */
export async function refreshOnForeground(): Promise<void> {
  const { completionsDay } = useRitualStore.getState();
  if (!completionsDay) return;
  if (completionsDay !== getTodayId()) {
    useRitualStore.getState().setTimeSegment(windowForClock(new Date()));
    await refreshAfterRollover();
    return;
  }
  await refreshSameDay();
}

async function refreshSameDay(): Promise<void> {
  const { uid, isSwitching } = useRitualStore.getState();
  if (!uid || isSwitching) return;
  const today = getTodayId();
  const startedAt = completionClock();
  const readId = nextReadId();
  let remote: RemoteCompletions;
  try {
    // Server only: an offline read must fail here and change nothing, not stand in as today.
    remote = await loadCompletions(uid, { fromServer: true });
  } catch (error) {
    if (!isOfflineRead(error)) reportHandledError('Same-day completion refresh failed', error);
    return;
  }
  adoptServerDay(uid, today, startedAt, readId, remote);
}

/**
 * Foreground refresh for an app resumed on a later day.
 *
 * `rolloverIfNewDay` drops the stale per-day overlay AND stamps `completionsDay`
 * with today, which declares the cleared overlay authoritative. If the reload
 * that is supposed to replace it then fails, leaving that stamp in place means no
 * later foreground ever rolls over again — the app keeps an empty completion set
 * it never verified. Putting the stale stamp back costs one extra clear on the next
 * foreground and buys an unlimited number of retries.
 *
 * Only while the cleared day is untouched, though. A server read can take seconds to fail offline,
 * and a tick made in that window is new-day state: restoring the stale stamp would let the next
 * toggle's rollover clear it again.
 */
export async function refreshAfterRollover(): Promise<void> {
  const staleDay = useRitualStore.getState().completionsDay;
  if (!useRitualStore.getState().rolloverIfNewDay()) return;
  const cleared = useRitualStore.getState();
  if (!cleared.uid) return;
  const today = getTodayId();
  const startedAt = completionClock();
  const readId = nextReadId();
  let remote: RemoteCompletions;
  try {
    // Server only, so an offline cache cannot stand in for the new day and stamp it.
    remote = await loadCompletions(cleared.uid, { fromServer: true });
  } catch (e) {
    // Once the store has been rebound to another account, this failure speaks for nobody.
    const now = useRitualStore.getState();
    if (now.uid !== cleared.uid) return;
    const untouched = now.rituals === cleared.rituals && now.todayCompleted === cleared.todayCompleted
      && now.completionOps === cleared.completionOps && now.completionsDay === cleared.completionsDay;
    if (untouched) useRitualStore.setState({ completionsDay: staleDay });
    if (!isOfflineRead(e)) reportHandledError('Completion reload after day rollover failed', e);
    return;
  }
  adoptServerDay(cleared.uid, today, startedAt, readId, remote);
  // The read only refreshes the completion maps; loadRituals owns the single overlay onto
  // `rituals`. Both must run or the two halves disagree. It never rejects.
  await useRitualStore.getState().loadRituals();
}

/**
 * Take the server's sets for today, with this device's unconfirmed taps laid over them. Every id the
 * server holds is kept, including one for a ritual this device has not loaded, so no later write
 * can drop it: writes carry single taps, never a set.
 */
function adoptServerDay(uid: string, today: string, startedAt: number, readId: number, remote: RemoteCompletions): void {
  const state = useRitualStore.getState();
  if (state.uid !== uid || state.completionsDay !== today || readId < newestApplied) return;
  newestApplied = readId;
  const shown = overlayChanges(remote.today, state.completionOps, uid, today, startedAt);
  useRitualStore.setState({
    rituals: applyCompletions(state.rituals, shown),
    todayCompleted: shown,
    completions: completionsWithToday(remote.byDate, shown, today),
    completionOps: pruneChanges(state.completionOps, uid, startedAt),
  });
  void retryCompletionChanges(useRitualStore.getState, useRitualStore.setState);
}
