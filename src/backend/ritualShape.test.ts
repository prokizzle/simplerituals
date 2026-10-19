import { describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/react-native';
import type { Event } from '@sentry/core';
import { beforeSendEvent } from '../observability/sentry';
import { parseRitualDTO, parseRitualRow, reportSkippedRituals } from './ritualShape';

vi.mock('@sentry/react-native', () => ({
  breadcrumbsIntegration: vi.fn(() => ({ name: 'Breadcrumbs' })),
  captureException: vi.fn(),
  logger: { info: vi.fn() },
}));

// SIM-206: the read-back boundary. Every field the read path uses is checked; a document that
// fails names the first field it fails on, and is never coerced into a ritual.
const DTO = {
  id: 'r1', title: 'Synthetic stretch', subtitle: '', displayTime: '7:00', tier: 'must',
  timeOfDay: 'morning', position: 2, listId: 'default-morning', uid: 'u1',
};
const ROW = {
  id: 'r1', user_id: 'u1', title: 'Synthetic stretch', subtitle: '', display_time: '7:00', tier: 'must',
  time_of_day: 'morning', position: 2, list_id: 'default-morning',
};

describe('parseRitualDTO (Firestore)', () => {
  it('accepts a well-formed document', () => {
    expect(parseRitualDTO(DTO)).toEqual({ ok: true, value: DTO });
  });

  it('accepts a document with no position: the read path orders it first, as before', () => {
    const { position: _position, ...legacy } = DTO;
    expect(parseRitualDTO(legacy)).toEqual({ ok: true, value: legacy });
  });

  it.each([null, undefined, 'text', 7, []])('refuses a value that is not a document (%j)', (raw) => {
    expect(parseRitualDTO(raw)).toEqual({ ok: false, field: 'document' });
  });

  it.each(['id', 'title', 'subtitle', 'displayTime', 'tier', 'timeOfDay'])('refuses a document missing %s', (field) => {
    const { [field as keyof typeof DTO]: _gone, ...rest } = DTO;
    expect(parseRitualDTO(rest)).toEqual({ ok: false, field });
  });

  it.each([
    ['id', ''],
    ['title', 3],
    ['displayTime', null],
    ['tier', 'urgent'],
    ['timeOfDay', 'night'],
    ['timeOfDay', 'constructor'],
    ['position', '2'],
    ['position', Number.NaN],
  ])('refuses %s = %j', (field, value) => {
    expect(parseRitualDTO({ ...DTO, [field]: value })).toEqual({ ok: false, field });
  });
});

describe('parseRitualRow (Supabase)', () => {
  it('accepts a well-formed row', () => {
    expect(parseRitualRow(ROW)).toEqual({ ok: true, value: ROW });
  });

  it.each([
    ['time_of_day', 'night'],
    ['tier', 'wontfix'],
    ['display_time', undefined],
    ['subtitle', undefined],
    ['position', 'first'],
  ])('refuses %s = %j, the same rule as Firestore', (field, value) => {
    expect(parseRitualRow({ ...ROW, [field]: value })).toEqual({ ok: false, field });
  });

  it('refuses a value that is not a row', () => {
    expect(parseRitualRow('row')).toEqual({ ok: false, field: 'document' });
  });
});

describe('reportSkippedRituals', () => {
  it('sends the failed checks through the Sentry scrubber intact', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reportSkippedRituals('firebase', ['tier', 'document', 'tier']);

    const [, hint] = vi.mocked(Sentry.captureException).mock.calls[0];
    const sent = beforeSendEvent({ extra: (hint as { extra: Event['extra'] }).extra } as Event);

    // `fields` is a reserved content key in sentryScrubPolicy, so the reason has its own name.
    expect(sent?.extra).toMatchObject({ backend: 'firebase', skipped: 3, failedChecks: 'tier,document' });
  });

  it('sends nothing when no document was skipped', () => {
    vi.mocked(Sentry.captureException).mockClear();
    reportSkippedRituals('supabase', []);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
