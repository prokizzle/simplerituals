// SimpleRituals v2 — Data (mirrors design handoff tokens.jsx)

export type Tier = 'must' | 'should' | 'could' | 'wont';

export interface Ritual {
  id: string;
  n: string; // name
  sub: string; // subtitle
  t: string; // display time
  tier: Tier;
  done: boolean;
}

export interface TimeConfig {
  label: string;
  sub: string;
  greeting: string;
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sun: string;
  copy: string;
}

export interface TierConfig {
  label: string;
  sub: string;
  mark: string;
  weight: number;
}

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

// Time-of-day configurations
/**
 * When each window opens — the single source of truth for both the reminder the
 * scheduler actually fires and the preview the first-run screen shows.
 *
 * These lived in two places once: the scheduler fired afternoon at 12:00 and
 * evening at 19:00 while onboarding previewed 13:00 and 19:30, so first run
 * promised nudge times that never arrived.
 */
export const WINDOW_START: Record<TimeOfDay, { hour: number; minute: number }> = {
  morning: { hour: 6, minute: 0 },
  afternoon: { hour: 12, minute: 0 },
  evening: { hour: 19, minute: 0 },
};

/** `WINDOW_START` as a zero-padded clock string, e.g. "06:00". */
export function windowStartLabel(window: TimeOfDay): string {
  const { hour, minute } = WINDOW_START[window];
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * The window Today opens on (SIM-238): the latest one whose `WINDOW_START` has passed. Before
 * morning starts it is still morning: the day rolls over at midnight, so last night's evening is
 * already gone and morning is the first window of the new day.
 */
export function windowForClock(now: Date): TimeOfDay {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const started = (['evening', 'afternoon', 'morning'] as TimeOfDay[]).find((window) => (
    WINDOW_START[window].hour * 60 + WINDOW_START[window].minute <= minutes
  ));
  return started ?? 'morning';
}

export const TIMES: Record<TimeOfDay, TimeConfig> = {
  morning: {
    label: 'Morning',
    sub: 'begins 6:00, ends 10:00',
    greeting: 'The day is still yours.',
    skyTop: '#f5ead8',
    skyMid: '#f1dfc0',
    skyBot: '#f7f3ef',
    sun: '#e8a55c',
    copy: 'A quieter start, held in six small acts.',
  },
  afternoon: {
    label: 'Afternoon',
    sub: 'begins 12:00, ends 17:00',
    greeting: 'Protect the block.',
    skyTop: '#f7f0e0',
    skyMid: '#f4ead4',
    skyBot: '#f7f3ef',
    sun: '#d9944a',
    copy: 'One deep block, guarded by a small ritual.',
  },
  evening: {
    label: 'Evening',
    sub: 'begins 19:00, ends 22:30',
    greeting: 'Wind the day down, gently.',
    skyTop: '#e8dcc7',
    skyMid: '#dcc8a9',
    skyBot: '#f0e8dc',
    sun: '#b5795a',
    copy: 'Signal the day is over. Tomorrow starts tonight.',
  },
};

// Tier configurations
export const TIERS: Record<Tier, TierConfig> = {
  must: { label: 'Must', sub: 'Non-negotiable', mark: '●', weight: 1.0 },
  should: { label: 'Should', sub: 'Want to, most days', mark: '◐', weight: 0.7 },
  could: { label: 'Could', sub: 'If time allows', mark: '○', weight: 0.4 },
  wont: { label: "Won't", sub: 'Intentionally parked', mark: '×', weight: 0.0 },
};

// Default rituals per time-of-day (matching iOS SimpleRituals OnboardingStarterRitualDefaults)
export const RITUALS_INITIAL: Record<TimeOfDay, Ritual[]> = {
  morning: [
    { id: 'm1', n: 'Glass of water', sub: 'on waking', t: '06:45', tier: 'must', done: false },
    { id: 'm2', n: 'Ten slow breaths', sub: 'before the phone', t: '07:00', tier: 'must', done: false },
    { id: 'm3', n: 'Step outside briefly', sub: 'light on the face', t: '08:00', tier: 'should', done: false },
    { id: 'm4', n: 'Journal one sentence', sub: 'in the margin', t: '', tier: 'could', done: false },
  ],
  afternoon: [
    { id: 'a1', n: 'Clear the desk', sub: 'make one surface quiet', t: '12:00', tier: 'must', done: false },
    { id: 'a2', n: 'Open one tab', sub: 'close the rest', t: '12:05', tier: 'must', done: false },
    { id: 'a3', n: 'Start a focus timer', sub: 'protect the block', t: '12:10', tier: 'should', done: false },
  ],
  evening: [
    { id: 'e1', n: 'Lay out tomorrow', sub: 'reduce morning friction', t: '19:00', tier: 'must', done: false },
    { id: 'e2', n: 'Dim the lights', sub: 'tell the room', t: '20:30', tier: 'must', done: false },
    { id: 'e3', n: 'Read one page', sub: 'something paper', t: '21:00', tier: 'should', done: false },
    { id: 'e4', n: 'Write one loose end', sub: 'park it for tomorrow', t: '21:20', tier: 'could', done: false },
    { id: 'e5', n: 'Plug in outside the bedroom', sub: 'make rest easier', t: '22:00', tier: 'could', done: false },
  ],
};

// Tier display order (matches design handoff)
export const TIER_ORDER: Tier[] = ['must', 'should', 'could', 'wont'];
