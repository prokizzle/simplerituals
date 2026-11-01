import type { TimeOfDay } from '../data/rituals';
import type { PaywallTrigger } from '../observability/sentry';

/**
 * The only events and properties the usage funnel may send (decision 035). Every property is a
 * fixed value or a small integer, so nothing a person typed, such as a ritual name, can be put
 * into one. `sanitizeAnalyticsEvent` enforces this at runtime; the types enforce it at the call site.
 */
export type OnboardingStep = 'welcome' | 'pack' | 'notify' | 'done';

export type AppOpenSource = 'cold_start' | 'foreground';

type NoProperties = Record<never, never>;

export interface AnalyticsEventMap {
  app_opened: { source: AppOpenSource };
  onboarding_step_viewed: { step: OnboardingStep };
  onboarding_step_completed: { step: OnboardingStep };
  ritual_completed: { window: TimeOfDay; count: number };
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

export type AnalyticsProperties = Readonly<Record<string, string | number>>;

type Rule = (value: unknown) => boolean;

/** A count above this is reported as this; nobody keeps more rituals in one part of the day. */
export const MAX_REPORTED_COUNT = 50;

const oneOf = (values: readonly string[]): Rule => (value) =>
  typeof value === 'string' && values.includes(value);

const smallCount: Rule = (value) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const WINDOWS: readonly TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const STEPS: readonly OnboardingStep[] = ['welcome', 'pack', 'notify', 'done'];
const TRIGGERS: readonly PaywallTrigger[] = ['locked_window', 'add_on_locked', 'settings_card'];
const SOURCES: readonly AppOpenSource[] = ['cold_start', 'foreground'];

const EVENT_RULES: Readonly<Record<AnalyticsEvent, Readonly<Record<string, Rule>>>> = {
  app_opened: { source: oneOf(SOURCES) },
  onboarding_step_viewed: { step: oneOf(STEPS) },
  onboarding_step_completed: { step: oneOf(STEPS) },
  ritual_completed: { window: oneOf(WINDOWS), count: smallCount },
  day_completed: {},
  locked_window_seen: { window: oneOf(WINDOWS) },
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

/** The property keys an event may carry, or null for an event outside the allowlist. */
export function analyticsPropertyKeys(event: string): readonly string[] | null {
  return isAnalyticsEvent(event) ? Object.keys(EVENT_RULES[event]) : null;
}

/**
 * The event as it may be sent, or null for an event outside the allowlist. A property outside the
 * event's allowlist, or with a value its rule rejects, is dropped rather than failing the event.
 */
export function sanitizeAnalyticsEvent(
  event: string,
  properties: Readonly<Record<string, unknown>> = {},
): { event: AnalyticsEvent; properties: AnalyticsProperties } | null {
  if (!isAnalyticsEvent(event)) return null;
  const rules = EVENT_RULES[event];
  const kept: Record<string, string | number> = {};
  for (const [key, rule] of Object.entries(rules)) {
    const value = properties[key];
    if (!rule(value)) continue;
    kept[key] = typeof value === 'number' ? Math.min(value, MAX_REPORTED_COUNT) : (value as string);
  }
  return { event, properties: kept };
}
