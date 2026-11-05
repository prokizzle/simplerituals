import { describe, expect, it } from 'vitest';
import { MAX_REPORTED_COUNT, analyticsPropertyKeys, isAnalyticsEvent, sanitizeAnalyticsEvent } from './analyticsEvents';
import { SNAPSHOT_KEYS } from './dailySnapshot';

describe('analytics event allowlist (decision 035)', () => {
  it('drops an event outside the allowlist', () => {
    expect(sanitizeAnalyticsEvent('ritual_renamed', { window: 'morning' })).toBeNull();
    expect(sanitizeAnalyticsEvent('$identify')).toBeNull();
    expect(isAnalyticsEvent('toString')).toBe(false);
  });

  it('keeps an allowlisted event and its allowlisted properties', () => {
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'evening', tier: 'could', count: 3 })).toEqual({
      event: 'ritual_completed',
      properties: { window: 'evening', tier: 'could', count: 3 },
    });
    expect(sanitizeAnalyticsEvent('paywall_viewed', { trigger: 'settings_card' })?.properties)
      .toEqual({ trigger: 'settings_card' });
  });

  it('never sends a property the event does not allow, such as a ritual name', () => {
    const sent = sanitizeAnalyticsEvent('ritual_completed', {
      window: 'morning',
      count: 1,
      name: 'Stretch for ten minutes',
      ritualId: 'x12ab',
      uid: 'firebase-uid',
    });
    expect(sent?.properties).toEqual({ window: 'morning', count: 1 });
  });

  it('drops a value its rule rejects instead of the whole event', () => {
    expect(sanitizeAnalyticsEvent('locked_window_seen', { window: 'Stretch for ten minutes' })).toEqual({
      event: 'locked_window_seen',
      properties: {},
    });
    expect(sanitizeAnalyticsEvent('onboarding_step_viewed', { step: 7 })?.properties).toEqual({});
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'morning', count: -1 })?.properties)
      .toEqual({ window: 'morning' });
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'morning', count: 1.5 })?.properties)
      .toEqual({ window: 'morning' });
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'morning', count: '2' })?.properties)
      .toEqual({ window: 'morning' });
  });

  it('caps a count, so an outlier cannot single out an install', () => {
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'morning', count: 400 })?.properties)
      .toEqual({ window: 'morning', count: MAX_REPORTED_COUNT });
  });

  it('sends an event without properties as an empty set', () => {
    expect(sanitizeAnalyticsEvent('day_completed', { anything: 'here' })).toEqual({
      event: 'day_completed',
      properties: {},
    });
    expect(sanitizeAnalyticsEvent('notification_opened')).toEqual({ event: 'notification_opened', properties: {} });
  });
});

/** What a person might type into a ritual, put where an enum belongs. */
const TYPED = 'Call my sister about the funeral';

describe('usage events (goodparts-1fnw)', () => {
  // [event, properties it may send, the same properties with typed text in every enum slot]
  const cases: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ['ritual_completed', { window: 'morning', tier: 'must', count: 2 }],
    ['ritual_uncompleted', { window: 'afternoon' }],
    ['ritual_added', { window: 'evening', tier: 'could', source: 'custom' }],
    ['ritual_edited', { window: 'morning', tier: 'wont' }],
    ['ritual_deleted', { window: 'afternoon', tier: 'should' }],
    ['ritual_moved', { from_window: 'morning', to_window: 'evening' }],
    ['ritual_postponed', { window: 'morning', tier: 'must' }],
    ['ritual_skipped', { window: 'evening', tier: 'should' }],
    ['pack_adopted', { pack_id: 'wind' }],
    ['screen_viewed', { screen: 'library' }],
    ['notification_permission', { result: 'skipped' }],
    ['reminders_changed', { enabled: false, window: 'all' }],
    ['account_linked', { provider: 'google' }],
  ];

  it.each(cases)('%s keeps its allowlisted values', (event, properties) => {
    expect(sanitizeAnalyticsEvent(event, properties)).toEqual({ event, properties });
  });

  it.each(cases)('%s drops a typed string in every slot, and any extra key', (event, properties) => {
    const typed = Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [key, typeof value === 'string' ? TYPED : value]),
    );
    const sent = sanitizeAnalyticsEvent(event, { ...typed, name: TYPED, note: TYPED });
    const kept = Object.fromEntries(Object.entries(properties).filter(([, value]) => typeof value !== 'string'));
    expect(sent?.properties).toEqual(kept);
    expect(JSON.stringify(sent)).not.toContain(TYPED);
  });

  it('sends the events without properties as an empty set', () => {
    for (const event of ['review_prompt_requested', 'account_deleted']) {
      expect(sanitizeAnalyticsEvent(event, { name: TYPED })).toEqual({ event, properties: {} });
    }
  });

  it('accepts only our pack ids', () => {
    expect(sanitizeAnalyticsEvent('pack_adopted', { pack_id: 'my-own-pack' })?.properties).toEqual({});
  });

  it('takes a yes/no for reminders, never a string or a number', () => {
    expect(sanitizeAnalyticsEvent('reminders_changed', { enabled: 'true', window: 'morning' })?.properties)
      .toEqual({ window: 'morning' });
    expect(sanitizeAnalyticsEvent('reminders_changed', { enabled: 1, window: 'morning' })?.properties)
      .toEqual({ window: 'morning' });
    expect(sanitizeAnalyticsEvent('reminders_changed', { enabled: true, window: 'all' })?.properties)
      .toEqual({ enabled: true, window: 'all' });
  });

  it('keeps a daily snapshot of counts and an age bucket, capping each count', () => {
    const counts = Object.fromEntries(SNAPSHOT_KEYS.map((key, index) => [key, index]));
    const sent = sanitizeAnalyticsEvent('daily_snapshot', {
      ...counts,
      morning_must: 900,
      days_since_install: '7-13',
      names: TYPED,
    });
    expect(sent?.properties).toEqual({ ...counts, morning_must: MAX_REPORTED_COUNT, days_since_install: '7-13' });
    expect(sanitizeAnalyticsEvent('daily_snapshot', { days_since_install: TYPED, evening_wont: '3' })?.properties)
      .toEqual({});
  });
});

describe('build channel (goodparts-1fnw)', () => {
  it('is sent with every event and kept by the last check', () => {
    expect(sanitizeAnalyticsEvent('day_completed', {}, { build_channel: 'preview' })?.properties)
      .toEqual({ build_channel: 'preview' });
    expect(analyticsPropertyKeys('day_completed')).toContain('build_channel');
    expect(analyticsPropertyKeys('screen_viewed')).toEqual(['screen', 'build_channel']);
  });

  it('accepts only the three channels, never a device or install id', () => {
    expect(sanitizeAnalyticsEvent('day_completed', {}, { build_channel: 'x12ab-device' })?.properties).toEqual({});
    expect(sanitizeAnalyticsEvent('day_completed', {}, { build_channel: 'production', device_id: 'abc' })?.properties)
      .toEqual({ build_channel: 'production' });
  });
});
