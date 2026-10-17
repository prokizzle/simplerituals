import { applyCompletionChange } from '../backend/writes';
import { applyChange, type CompletionChange } from '../data/completionOp';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { getTodayId } from '../utils/ritualUtils';
import { reportHandledError } from '../utils/reportHandledError';
import { enqueueCompletionWrite } from './completionWriteQueue';
import { refreshSourceJournal } from './journalRefresh';
import { nextCompletionState } from './ritualStore.helpers';
import type { QueuedChange, RitualState } from './ritualStore.types';
import { WriteTimeoutError, withWriteTimeout } from './writeTimeout';

type GetState = () => RitualState;
type SetState = (partial: Partial<RitualState> | ((state: RitualState) => Partial<RitualState>)) => void;

// A logical clock over tap creation and settlement. A refresh notes it when its read starts: a tap
// confirmed before then is in the server's answer, anything later is laid over it.
let clock = 0;
const tick = () => {
  clock += 1;
  return clock;
};
export const completionClock = () => clock;

const sameTarget = (a: CompletionChange, b: CompletionChange) => (
  a.uid === b.uid && a.dayId === b.dayId && a.window === b.window && a.ritualId === b.ritualId
);
/** A tap the retry banner reports: failed, or past its deadline and not yet settled. */
const isUnsaved = (op: QueuedChange) => op.status === 'failed' || op.status === 'late';
const isLatest = (op: QueuedChange, ops: readonly QueuedChange[]) => (
  !ops.some((other) => other.seq > op.seq && sameTarget(other, op))
);

/**
 * Record one tap in today's local sets and send it (SIM-238). The change, its day and its window
 * are fixed here, at the tap: a write that runs after midnight still lands on the day it was made.
 * Resolves true once the server holds it.
 */
export function recordCompletionChange(
  window: TimeOfDay,
  ritualId: string,
  kind: CompletionChange['kind'],
  get: GetState,
  set: SetState,
): Promise<boolean> {
  get().rolloverIfNewDay();
  const { uid } = get();
  const dayId = getTodayId();
  // The ritual's own flag follows the tap too: a refresh that landed before it (a move whose
  // definition write was still in flight) may have cleared it (#1064).
  set((state) => ({
    ...nextCompletionState(state, window, applyChange(state.todayCompleted[window], { ritualId, kind }), dayId),
    rituals: { ...state.rituals, [window]: withDone(state.rituals[window], ritualId, kind === 'add') },
  }));
  if (!uid) return Promise.resolve(false);
  const queued: QueuedChange = { uid, dayId, window, ritualId, kind, seq: tick(), status: 'sending', settledAt: 0 };
  // Only the newest tap on a ritual is ever retried, so a failed older one is dropped here.
  set((state) => ({
    completionOps: [...state.completionOps.filter((op) => !(op.status === 'failed' && sameTarget(op, queued))), queued],
  }));
  const sent = send(queued, set);
  void retryCompletionChanges(get, set);
  return sent;
}

function withDone(list: readonly Ritual[], ritualId: string, done: boolean): Ritual[] {
  return list.map((ritual) => (ritual.id === ritualId && ritual.done !== done ? { ...ritual, done } : ritual));
}

/** Send every failed tap again, oldest first. A tap stays queued until the server holds it. */
export async function retryCompletionChanges(get: GetState, set: SetState): Promise<void> {
  const { uid, completionOps } = get();
  const due = completionOps.filter((op) => op.uid === uid && op.status === 'failed' && isLatest(op, completionOps));
  if (due.length === 0) return;
  const seqs = new Set(due.map((op) => op.seq));
  set((state) => ({
    completionOps: state.completionOps.map((op) => (seqs.has(op.seq) ? { ...op, status: 'sending', settledAt: 0 } : op)),
  }));
  await Promise.all(due.map((op) => send(op, set)));
}

/** Server ids per window for `dayId`, with this device's taps the read could not have seen laid over them. */
export function overlayChanges(
  server: Record<TimeOfDay, string[]>,
  ops: readonly QueuedChange[],
  uid: string,
  dayId: string,
  readStartedAt: number,
): Record<TimeOfDay, string[]> {
  const shown = { morning: [...(server.morning ?? [])], afternoon: [...(server.afternoon ?? [])], evening: [...(server.evening ?? [])] };
  for (const op of ops) {
    if (op.uid !== uid || op.dayId !== dayId) continue;
    if (op.status === 'done' && op.settledAt <= readStartedAt) continue;
    shown[op.window] = applyChange(shown[op.window], op);
  }
  return shown;
}

/** Drop taps a read has accounted for, and every tap of another account. */
export function pruneChanges(ops: readonly QueuedChange[], uid: string, readStartedAt: number): QueuedChange[] {
  return ops.filter((op) => op.uid === uid && !(op.status === 'done' && op.settledAt <= readStartedAt));
}

async function send(op: QueuedChange, set: SetState): Promise<boolean> {
  const change: CompletionChange = { uid: op.uid, dayId: op.dayId, window: op.window, ritualId: op.ritualId, kind: op.kind };
  try {
    await withWriteTimeout(enqueueCompletionWrite(`${op.uid}_${op.dayId}_${op.window}`, async () => {
      await applyCompletionChange(change);
      await refreshSourceJournal(op.uid, 'sync-completion', { timeKey: op.window, todayId: op.dayId });
    }));
    settle(op.seq, 'done', set);
    return true;
  } catch (error) {
    if (error instanceof WriteTimeoutError) {
      // The write can still land. Until it settles the tap shows as failed but is not re-sent, so a
      // retry cannot duplicate it; a late commit confirms it, a late failure makes it retryable.
      settle(op.seq, 'late', set);
      void error.settled.then(
        () => settle(op.seq, 'done', set),
        (late) => {
          reportHandledError('Sync completion failed', late, { timeKey: op.window });
          settle(op.seq, 'failed', set);
        },
      );
    } else {
      settle(op.seq, 'failed', set);
      reportHandledError('Sync completion failed', error, { timeKey: op.window });
    }
    return false;
  }
}

function settle(seq: number, status: QueuedChange['status'], set: SetState): void {
  const settledAt = tick();
  set((state) => {
    // A failed tap that a newer tap on the same ritual has superseded is dropped, never retried.
    const completionOps = state.completionOps.flatMap((op) => {
      if (op.seq !== seq) return [op];
      if (status === 'failed' && !isLatest(op, state.completionOps)) return [];
      return [{ ...op, status, settledAt }];
    });
    const failed = completionOps.find((op) => op.uid === state.uid && isUnsaved(op));
    return { completionOps, completionSyncError: failed?.window ?? null };
  });
}
