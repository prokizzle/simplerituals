import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase/config';
import { Ritual, TimeOfDay } from '../data/rituals';
import { type RitualDTO, dtoToRitual } from '../utils/ritualUtils';
import { parseRitualDTO, reportSkippedRituals } from '../backend/ritualShape';

export interface RitualLoadResult {
  rituals: Record<TimeOfDay, Ritual[]>;
  activePackId: string;
}

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

export async function fetchRituals(uid: string): Promise<RitualLoadResult> {
  const snapshot = await getDocs(collection(db, 'users', uid, 'rituals'));
  const buckets: Record<TimeOfDay, RitualDTO[]> = { morning: [], afternoon: [], evening: [] };

  // Checked, never cast (SIM-206): a malformed document is skipped and reported, not half-read.
  const skipped: string[] = [];
  snapshot.forEach((d) => {
    const parsed = parseRitualDTO(d.data());
    if (parsed.ok) buckets[parsed.value.timeOfDay].push(parsed.value);
    else skipped.push(parsed.field);
  });
  reportSkippedRituals('firebase', skipped);

  // Empty windows stay empty — no seed fallback. An empty list is a real,
  // distinct state (new user / cleared window) handled by the UI's empty state.
  const loaded: Record<TimeOfDay, Ritual[]> = { morning: [], afternoon: [], evening: [] };
  for (const key of WINDOWS) {
    loaded[key] = buckets[key]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map(dtoToRitual);
  }

  let activePackId = 'slow';
  try {
    const profileSnap = await getDocs(collection(db, 'users', uid, 'profile'));
    if (!profileSnap.empty) {
      activePackId = profileSnap.docs[0].data().activePackId || 'slow';
    }
  } catch {
    // profile read is best-effort
  }

  return { rituals: loaded, activePackId };
}
