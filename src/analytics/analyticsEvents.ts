import { PACKS } from '../data/packs';
import type { Tier, TimeOfDay } from '../data/rituals';
import type { PaywallTrigger } from '../observability/sentry';
import { BUILD_CHANNELS, type BuildChannel } from './buildChannel';
import { SNAPSHOT_KEYS, type DailySnapshotCounts, type InstallAgeBucket } from './dailySnapshot';

/**
 * The only events and properties the usage funnel may send (decision 035). Every property is a
 * fixed value, a yes/no, or a small integer, so nothing a person typed, such as a ritual name, can
 * be put into one. `sanitizeAnalyticsEvent` enforces this at runtime; the types enforce it at the
 * call site.
 */
export type OnboardingStep = 'welcome' | 'pack' | 'notify' | 'done';

export type AppOpenSource = 'cold_start' | 'foreground';

/** Where a new ritual came from: typed by the person, or taken from one of our packs. */
export type RitualSource = 'custom' | 'pack';

/** The screens and sheets a person can open. Ours, never a ritual's name. */
export type ScreenName = 'today' | 'settings' | 'calendar' | 'editor' | 'library' | 'stats';

export type NotificationPermissionResult = 'granted' | 'denied' | 'skipped';

/** One part of the day, or `all` for the master "gentle nudges" switch. */
export type ReminderScope = TimeOfDay | 'all';

export type LinkProvider = 'apple' | 'google';

/** Our pack ids, fixed at build time. */
export type PackId = string;

type NoProperties = Record<never, never>;

export interface AnalyticsEventMap {
  app_opened: { source: AppOpenSource };
  onboarding_step_viewed: { step: OnboardingStep };
  onboarding_step_completed: { step: OnboardingStep };
  ritual_completed: { window: TimeOfDay; tier: Tier; count: number };
  ritual_uncompleted: { window: TimeOfDay };
  ritual_added: { window: TimeOfDay; tier: Tier; source: RitualSource };
  ritual_edited: { window: TimeOfDay; tier: Tier };
  ritual_deleted: { window: TimeOfDay; tier: Tier };
  ritual_moved: { from_window: TimeOfDay; to_window: TimeOfDay };
  ritual_postponed: { window: TimeOfDay; tier: Tier };
  ritual_skipped: { window: TimeOfDay; tier: Tier };
  pack_adopted: { pack_id: PackId };
  screen_viewed: { screen: ScreenName };
  notification_permission: { result: NotificationPermissionResult };
  reminders_changed: { enabled: boolean; window: ReminderScope };
  review_prompt_requested: NoProperties;
  account_linked: { provider: LinkProvider };
  account_deleted: NoProperties;
  daily_snapshot: DailySnapshotCounts & { days_since_install: InstallAgeBucket };
  day_completed: NoProperties;
  locked_window_seen: { window: TimeOfDay };
  paywall_viewed: { trigger: PaywallTrigger };
  purchase_started: NoProperties;
  purchase_completed: NoProperties;
  purchase_cancelled: NoProperties;
  purchase_pending: NoProperties;
  purchase_failed: NoProperties;
  notification_opened: NoProperties;
}

export type AnalyticsEvent = keyof AnalyticsEventMap;

export type AnalyticsValue = string | number | boolean;

export type AnalyticsProperties = Readonly<Record<string, AnalyticsValue>>;

/** Sent with every event, beside its own properties. */
export interface CommonProperties {
  build_channel: BuildChannel;
}

type Rule = (value: unknown) => boolean;

/** A count above this is reported as this; nobody keeps more rituals in one part of the day. */
export const MAX_REPORTED_COUNT = 50;

const oneOf = (values: readonly string[]): Rule => (value) =>
  typeof value === 'string' && values.includes(value);

const smallCount: Rule = (value) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const yesNo: Rule = (value) => typeof value === 'boolean';

const WINDOWS: readonly TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const TIERS: readonly Tier[] = ['must', 'should', 'could', 'wont'];
const STEPS: readonly OnboardingStep[] = ['welcome', 'pack', 'notify', 'done'];
const TRIGGERS: readonly PaywallTrigger[] = ['locked_window', 'add_on_locked', 'settings_card'];
const SOURCES: readonly AppOpenSource[] = ['cold_start', 'foreground'];
const RITUAL_SOURCES: readonly RitualSource[] = ['custom', 'pack'];
const SCREENS: readonly ScreenName[] = ['today', 'settings', 'calendar', 'editor', 'library', 'stats'];
const PERMISSION_RESULTS: readonly NotificationPermissionResult[] = ['granted', 'denied', 'skipped'];
const REMINDER_SCOPES: readonly ReminderScope[] = [...WINDOWS, 'all'];
const PROVIDERS: readonly LinkProvider[] = ['apple', 'google'];
const PACK_IDS: readonly PackId[] = PACKS.map((pack) => pack.id);
const INSTALL_AGES: readonly InstallAgeBucket[] = ['0', '1-6', '7-13', '14-29', '30-89', '90+'];

const window = oneOf(WINDOWS);
const tier = oneOf(TIERS);

const SNAPSHOT_RULES: Readonly<Record<string, Rule>> = {
  ...Object.fromEntries(SNAPSHOT_KEYS.map((key) => [key, smallCount])),
  days_since_install: oneOf(INSTALL_AGES),
};

const COMMON_RULES: Readonly<Record<keyof CommonProperties, Rule>> = {
  build_channel: oneOf(BUILD_CHANNELS),
};

const EVENT_RULES: Readonly<Record<AnalyticsEvent, Readonly<Record<string, Rule>>>> = {
  app_opened: { source: oneOf(SOURCES) },
  onboarding_step_viewed: { step: oneOf(STEPS) },
  onboarding_step_completed: { step: oneOf(STEPS) },
  ritual_completed: { window, tier, count: smallCount },
  ritual_uncompleted: { window },
  ritual_added: { window, tier, source: oneOf(RITUAL_SOURCES) },
  ritual_edited: { window, tier },
  ritual_deleted: { window, tier },
  ritual_moved: { from_window: window, to_window: window },
  ritual_postponed: { window, tier },
  ritual_skipped: { window, tier },
  pack_adopted: { pack_id: oneOf(PACK_IDS) },
  screen_viewed: { screen: oneOf(SCREENS) },
  notification_permission: { result: oneOf(PERMISSION_RESULTS) },
  reminders_changed: { enabled: yesNo, window: oneOf(REMINDER_SCOPES) },
  review_prompt_requested: {},
  account_linked: { provider: oneOf(PROVIDERS) },
  account_deleted: {},
  daily_snapshot: SNAPSHOT_RULES,
  day_completed: {},
  locked_window_seen: { window },
  paywall_viewed: { trigger: oneOf(TRIGGERS) },
  purchase_started: {},
  purchase_completed: {},
  purchase_cancelled: {},
  purchase_pending: {},
  purchase_failed: {},
  notification_opened: {},
};

export function isAnalyticsEvent(event: string): event is AnalyticsEvent {
  return Object.hasOwn(EVENT_RULES, event);
}

/**
 * The property keys an event may carry, the common ones included, or null for an event outside the
 * allowlist.
 */
export function analyticsPropertyKeys(event: string): readonly string[] | null {
  return isAnalyticsEvent(event) ? [...Object.keys(EVENT_RULES[event]), ...Object.keys(COMMON_RULES)] : null;
}

function keep(rules: Readonly<Record<string, Rule>>, properties: Readonly<Record<string, unknown>>, kept: Record<string, AnalyticsValue>): void {
  for (const [key, rule] of Object.entries(rules)) {
    const value = properties[key];
    if (!rule(value)) continue;
    kept[key] = typeof value === 'number' ? Math.min(value, MAX_REPORTED_COUNT) : (value as string | boolean);
  }
}

/**
 * The event as it may be sent, or null for an event outside the allowlist. A property outside the
 * event's allowlist, or with a value its rule rejects, is dropped rather than failing the event.
 * `common` carries what every event is sent with (the build channel), checked the same way.
 */
export function sanitizeAnalyticsEvent(
  event: string,
  properties: Readonly<Record<string, unknown>> = {},
  common: Readonly<Record<string, unknown>> = {},
): { event: AnalyticsEvent; properties: AnalyticsProperties } | null {
  if (!isAnalyticsEvent(event)) return null;
  const kept: Record<string, AnalyticsValue> = {};
  keep(EVENT_RULES[event], properties, kept);
  keep(COMMON_RULES, common, kept);
  return { event, properties: kept };
}
