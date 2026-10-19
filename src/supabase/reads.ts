import { supabase } from './config';
import { TimeOfDay } from '../data/rituals';
import type { RitualLoadResult } from '../store/ritualLoadOperations';
import type { CompletionsResult } from '../store/completionOperations';
import { getTodayDateId, type CompletionStatus } from '../utils/dateUtils';
import { rowToRitual, rowToCompletion, type RitualRow, type CompletionRow } from './mappers';
import { parseRitualRow, reportSkippedRituals } from '../backend/ritualShape';

// Supabase ports of fetchRituals (src/store/ritualLoadOperations.ts) and
// fetchCompletions (src/store/completionOperations.ts). They return the SAME
// RitualLoadResult / CompletionsResult shapes so the store stays backend-
// agnostic: bucket-by-time_of_day, sort by position asc, default pack 'slow',
// kept-if-ANY sticky day aggregation, and the today-window overlay.
const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

export async function fetchRitualsSupabase(uid: string): Promise<RitualLoadResult> {
  const { data, error } = await supabase.from('rituals').select('*').eq('user_id', uid);
  if (error) throw error;

  const buckets: Record<TimeOfDay, RitualRow[]> = { morning: [], afternoon: [], evening: [] };
  // The same boundary check as the Firestore read (SIM-206).
  const skipped: string[] = [];
  (data ?? []).forEach((row) => {
    const parsed = parseRitualRow(row);
    if (parsed.ok) buckets[parsed.value.time_of_day].push(parsed.value);
    else skipped.push(parsed.field);
  });
  reportSkippedRituals('supabase', skipped);

  const loaded: RitualLoadResult['rituals'] = { morning: [], afternoon: [], evening: [] };
  for (const key of WINDOWS) {
    loaded[key] = buckets[key].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(rowToRitual);
  }

  // Best-effort profile read (mirrors the Firebase fetchRituals try/catch): a
  // profile failure must NOT fail the whole load — rituals still return with
  // activePackId defaulting to 'slow'.
  let activePackId = 'slow';
  try {
    const { data: prof } = await supabase
      .from('profile')
      .select('active_pack_id')
      .eq('user_id', uid)
      .maybeSingle();
    if (prof?.active_pack_id) activePackId = prof.active_pack_id;
  } catch {
    // profile read is best-effort
  }

  return { rituals: loaded, activePackId };
}

export async function fetchCompletionsSupabase(uid: string): Promise<CompletionsResult> {
  const { data, error } = await supabase.from('completions').select('*').eq('user_id', uid);
  if (error) throw error;

  const todayId = getTodayDateId();
  const byDate: Record<string, CompletionStatus> = {};
  const today: Record<TimeOfDay, string[]> = { morning: [], afternoon: [], evening: [] };

  (data ?? []).forEach((row) => {
    const c = rowToCompletion(row as CompletionRow);
    if (c.completedIds.length > 0) byDate[c.dateId] = 'kept';
    else if (byDate[c.dateId] !== 'kept') byDate[c.dateId] = 'missed';
    if (c.dateId === todayId && c.timeOfDay && today[c.timeOfDay]) today[c.timeOfDay] = c.completedIds;
  });

  return { byDate, today };
}
