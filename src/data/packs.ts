import { Tier, TimeOfDay } from './rituals';

export interface Pack {
  id: string;
  name: string;
  sub: string;
  by: string;
  count: number;
  free: boolean;
  tone: TimeOfDay;
  icon: string;
  rituals: Array<{
    n: string;
    sub: string;
    t: string;
    tier: Tier;
  }>;
}

export const PACKS: Pack[] = [
  { id: 'slow',    name: 'Slow Morning',       sub: 'Four small acts before nine.',     by: 'Ana Lo',    count: 4, free: true,  tone: 'morning',   icon: 'slowmorning', rituals: [] },
  { id: 'deep',    name: 'Deep Work Block',    sub: 'Open one tab. Close the rest.',    by: 'M. Reilly', count: 3, free: true,  tone: 'afternoon', icon: 'deepwork',    rituals: [] },
  { id: 'wind',    name: 'Wind-Down Ritual',   sub: 'Lay tomorrow out. Then close.',    by: 'Editorial', count: 5, free: false, tone: 'evening',   icon: 'winddown',    rituals: [] },
  { id: 'startup', name: "A Founder's Day",    sub: 'Tight loops, kind margins.',       by: 'K. Adler',  count: 6, free: false, tone: 'morning',   icon: 'startup',     rituals: [] },
  { id: 'grief',   name: 'After a Hard Year',  sub: 'Small things, on a tired day.',   by: 'Editorial', count: 3, free: true,  tone: 'evening',   icon: 'grief',       rituals: [] },
  { id: 'sober',   name: 'Quiet Sundays',      sub: 'A weekly reset, no internet.',    by: 'J. Ng',     count: 4, free: false, tone: 'morning',   icon: 'sober',       rituals: [] },
];

export const PACK_RITUALS: Record<string, Array<{ n: string; sub: string; t: string; tier: Tier }>> = {
  slow: [
    { n: 'Glass of water',       sub: 'on waking',          t: '06:45', tier: 'must'   },
    { n: 'Ten slow breaths',     sub: 'before the phone',   t: '07:00', tier: 'must'   },
    { n: 'Step outside briefly', sub: 'light on the face',  t: '08:00', tier: 'should' },
    { n: 'Journal one sentence', sub: 'in the margin',      t: '',     tier: 'could'  },
  ],
  deep: [
    { n: 'Clear the desk',       sub: 'one surface, empty', t: '13:00', tier: 'must'   },
    { n: 'One tab, one task',    sub: 'close the rest',     t: '13:05', tier: 'must'   },
    { n: 'Phone in a drawer',    sub: 'out of reach',       t: '13:10', tier: 'should' },
  ],
  wind: [
    { n: 'Tidy the kitchen',     sub: 'five-minute reset',  t: '19:30', tier: 'must'   },
    { n: 'Lay out tomorrow',     sub: 'clothes and keys',   t: '21:00', tier: 'should' },
    { n: 'Read, not scroll',     sub: 'twenty minutes',     t: '21:15', tier: 'should' },
    { n: 'Gratitude, one line',  sub: 'on paper',           t: '21:45', tier: 'could'  },
    { n: 'Lights low',           sub: 'wind the day down',  t: '22:00', tier: 'could'  },
  ],
  startup: [
    { n: 'Top three, written',     sub: 'before anything',  t: '08:00', tier: 'must'   },
    { n: 'Inbox once, at ten',     sub: 'then close it',    t: '10:00', tier: 'should' },
    { n: 'Walk after lunch',       sub: 'ten minutes',      t: '13:00', tier: 'should' },
    { n: 'Ship one small thing',   sub: 'however small',    t: '16:00', tier: 'must'   },
    { n: 'Close the laptop',       sub: 'a hard stop',      t: '18:30', tier: 'must'   },
    { n: "Note tomorrow's first",  sub: 'one line',         t: '18:45', tier: 'could'  },
  ],
  grief: [
    { n: 'Drink a full glass',     sub: 'on waking',        t: '', tier: 'must'   },
    { n: 'Outside for five',       sub: 'light on the face',t: '', tier: 'should' },
    { n: 'One kind line, to you',  sub: 'on paper',         t: '', tier: 'could'  },
  ],
  sober: [
    { n: 'No internet til noon',   sub: 'leave it sleeping',t: '',         tier: 'must'   },
    { n: 'A long walk',            sub: 'an hour, no aim',  t: '10:00', tier: 'should' },
    { n: 'Cook something slow',    sub: 'with your hands',  t: '13:00', tier: 'should' },
    { n: 'Write the week ahead',   sub: 'a quiet page',     t: '17:00', tier: 'could'  },
  ],
};

export const FILTERS = [
  { id: 'all',   label: 'All' },
  { id: 'morn',  label: 'Morning' },
  { id: 'focus', label: 'Focus' },
  { id: 'wind',  label: 'Wind-down' },
  { id: 'plus',  label: 'Rituals+' },
] as const;
