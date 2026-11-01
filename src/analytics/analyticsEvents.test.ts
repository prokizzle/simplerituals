import { describe, expect, it } from 'vitest';
import { MAX_REPORTED_COUNT, isAnalyticsEvent, sanitizeAnalyticsEvent } from './analyticsEvents';

describe('analytics event allowlist (decision 035)', () => {
  it('drops an event outside the allowlist', () => {
    expect(sanitizeAnalyticsEvent('ritual_renamed', { window: 'morning' })).toBeNull();
    expect(sanitizeAnalyticsEvent('$identify')).toBeNull();
    expect(isAnalyticsEvent('toString')).toBe(false);
  });

  it('keeps an allowlisted event and its allowlisted properties', () => {
    expect(sanitizeAnalyticsEvent('ritual_completed', { window: 'evening', count: 3 })).toEqual({
      event: 'ritual_completed',
      properties: { window: 'evening', count: 3 },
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
