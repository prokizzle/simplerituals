import { Ritual, Tier, TimeOfDay } from '../data/rituals';
import { getTodayDateId } from './dateUtils';

// The ritual document is the durable definition only. Per-day completion lives
// in the completion docs, so `done` is never persisted here.
export interface RitualDTO {
  id: string;
  title: string;
  subtitle: string;
  displayTime: string;
  tier: Tier;
  timeOfDay: TimeOfDay;
  position: number;
  listId: string;
  uid: string;
}

/** Single source for today's id (delegates to dateUtils to avoid drift). */
export function getTodayId(): string {
  return getTodayDateId();
}

export function ritualToDTO(ritual: Ritual, timeOfDay: TimeOfDay, position: number, uid: string): RitualDTO {
  return {
    id: ritual.id,
    title: ritual.n,
    subtitle: ritual.sub,
    displayTime: ritual.t,
    tier: ritual.tier,
    timeOfDay,
    position,
    listId: `default-${timeOfDay}`,
    uid,
  };
}

export function dtoToRitual(dto: RitualDTO): Ritual {
  // Always hydrate not-done; today's completions are overlaid separately.
  return {
    id: dto.id,
    n: dto.title,
    sub: dto.subtitle,
    t: dto.displayTime.includes(':') ? dto.displayTime : '',
    tier: dto.tier,
    done: false,
  };
}

/** Overlay today's completed ids onto loaded rituals to set per-day `done`. */
export function applyCompletions(
  rituals: Record<TimeOfDay, Ritual[]>,
  completed: Record<TimeOfDay, string[]>,
): Record<TimeOfDay, Ritual[]> {
  const result = {} as Record<TimeOfDay, Ritual[]>;
  (Object.keys(rituals) as TimeOfDay[]).forEach((window) => {
    const ids = new Set(completed[window] ?? []);
    result[window] = rituals[window].map((r) => ({ ...r, done: ids.has(r.id) }));
  });
  return result;
}

export function inferTimeOfDay(t: string, packTone: TimeOfDay): TimeOfDay {
  const hour = Number.parseInt(t.split(':')[0], 10);
  if (!Number.isFinite(hour)) return packTone;
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 19) return 'afternoon';
  return 'evening';
}

export function flipRitualDone(list: Ritual[], id: string): Ritual[] {
  return list.map((r) => (r.id === id ? { ...r, done: !r.done } : r));
}

export function moveRitualToEnd(list: Ritual[], id: string): Ritual[] {
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return list;
  const result = [...list];
  const [item] = result.splice(idx, 1);
  result.push(item);
  return result;
}

export function collectCompletedIds(rituals: Ritual[]): string[] {
  return rituals.filter((r) => r.done).map((r) => r.id);
}
