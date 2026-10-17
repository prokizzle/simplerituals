import { collection, getDocs, getDocsFromServer } from 'firebase/firestore';
import { db } from '../firebase/config';
import { getTodayDateId, type CompletionStatus } from '../utils/dateUtils';
import type { TimeOfDay } from '../data/rituals';

interface CompletionDoc {
  dateId: string;
  completedIds?: string[];
  timeOfDay?: TimeOfDay;
}

export interface CompletionsResult {
  /** Day-level status for the calendar/stats. */
  byDate: Record<string, CompletionStatus>;
  /** Today's completed ritual ids per window, for overlaying `done`. */
  today: Record<TimeOfDay, string[]>;
}

export interface CompletionReadOptions {
  /**
   * Read the server or reject. Offline under React Native, getDocs resolves from Firestore's
   * eager-GC memory cache, usually empty, instead of rejecting. A refresh that would replace
   * what the app already shows must not take that for the server's answer (SIM-238 review B).
   */
  fromServer?: boolean;
}

export async function fetchCompletions(
  uid: string,
  options: CompletionReadOptions = {},
): Promise<CompletionsResult> {
  const ref = collection(db, 'users', uid, 'completions');
  const snapshot = await (options.fromServer ? getDocsFromServer(ref) : getDocs(ref));
  const todayId = getTodayDateId();
  // A single day can have multiple docs (one per timeOfDay). Day counts as
  // 'kept' if ANY time-window had at least one ritual completed.
  const byDate: Record<string, CompletionStatus> = {};
  const today: Record<TimeOfDay, string[]> = { morning: [], afternoon: [], evening: [] };
  snapshot.forEach((d) => {
    const data = d.data() as CompletionDoc;
    if (!data.dateId) return;
    const ids = data.completedIds ?? [];
    if (ids.length > 0) {
      byDate[data.dateId] = 'kept';
    } else if (byDate[data.dateId] !== 'kept') {
      byDate[data.dateId] = 'missed';
    }
    if (data.dateId === todayId && data.timeOfDay && today[data.timeOfDay]) {
      today[data.timeOfDay] = ids;
    }
  });
  return { byDate, today };
}
