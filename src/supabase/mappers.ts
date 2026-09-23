import type { Ritual, Tier, TimeOfDay } from '../data/rituals';

// Snake_case Supabase rows ↔ the existing plain models. Mirrors the field
// renames in ritualToDTO/dtoToRitual (src/utils/ritualUtils.ts): n→title,
// sub→subtitle, t→display_time. `done` is per-day state, never stored on the
// ritual row, so reads always hydrate done=false (overlaid from completions
// later). The pure mappers/stats in ../utils are NEVER touched by this module.

export interface RitualRow {
  id: string;
  user_id: string;
  title: string;
  subtitle: string;
  display_time: string;
  tier: Tier;
  time_of_day: TimeOfDay;
  position: number;
  list_id: string;
  created_at?: string;
}

export interface CompletionRow {
  user_id: string;
  date_id: string;
  time_of_day: TimeOfDay;
  completed_ids: string[] | null;
  updated_at?: string;
}

export function ritualToRow(
  ritual: Ritual,
  timeOfDay: TimeOfDay,
  position: number,
  uid: string,
): Omit<RitualRow, 'created_at'> {
  return {
    id: ritual.id,
    user_id: uid,
    title: ritual.n,
    subtitle: ritual.sub,
    display_time: ritual.t,
    tier: ritual.tier,
    time_of_day: timeOfDay,
    position,
    list_id: `default-${timeOfDay}`,
  };
}

export function rowToRitual(row: RitualRow): Ritual {
  const t = row.display_time.includes(':') ? row.display_time : '';
  return { id: row.id, n: row.title, sub: row.subtitle, t, tier: row.tier, done: false };
}

export function rowToCompletion(row: CompletionRow): { dateId: string; timeOfDay: TimeOfDay; completedIds: string[] } {
  // Postgres `date` usually serializes as 'YYYY-MM-DD' but can arrive as a full
  // timestamp; slice to the date so statsUtils' string math stays untouched.
  return {
    dateId: String(row.date_id).slice(0, 10),
    timeOfDay: row.time_of_day,
    completedIds: row.completed_ids ?? [],
  };
}
