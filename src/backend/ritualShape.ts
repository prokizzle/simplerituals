import { TIERS, type TimeOfDay } from '../data/rituals';
import type { RitualRow } from '../supabase/mappers';
import type { RitualDTO } from '../utils/ritualUtils';
import { reportHandledError } from '../utils/reportHandledError';

/**
 * The read-back boundary for ritual documents (SIM-206). Both backends' reads were cast straight
 * to their DTO type; a legacy or corrupt document was silently half-read, and one missing
 * `displayTime` threw and failed the whole load. Each field the read path uses is checked here.
 * A document that fails names the first field it fails on, and the caller skips it.
 *
 * `position` may be absent: every writer sets it, and the read path has always ordered a document
 * without one first. Fields the read path never uses (`listId`, `uid`) are not checked.
 * Hand-rolled on purpose: one shape, two spellings, no dependency (no ADR needed).
 */
export type ParsedRitual<T> = { ok: true; value: T } | { ok: false; field: string };

const WINDOWS: readonly string[] = ['morning', 'afternoon', 'evening'] satisfies TimeOfDay[];

type Check = (value: unknown) => boolean;
const isText: Check = (value) => typeof value === 'string';
const isId: Check = (value) => typeof value === 'string' && value !== '';
const isTier: Check = (value) => typeof value === 'string' && Object.hasOwn(TIERS, value);
const isWindow: Check = (value) => typeof value === 'string' && WINDOWS.includes(value);
const isPosition: Check = (value) => value === undefined || value === null || Number.isFinite(value);

/** Field name to check, in the order a failure is reported. */
type Shape = readonly (readonly [string, Check])[];

const DTO_SHAPE: Shape = [
  ['id', isId], ['title', isText], ['subtitle', isText], ['displayTime', isText],
  ['tier', isTier], ['timeOfDay', isWindow], ['position', isPosition],
];
const ROW_SHAPE: Shape = [
  ['id', isId], ['title', isText], ['subtitle', isText], ['display_time', isText],
  ['tier', isTier], ['time_of_day', isWindow], ['position', isPosition],
];

function parse<T>(raw: unknown, shape: Shape): ParsedRitual<T> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, field: 'document' };
  const fields = raw as Record<string, unknown>;
  const failed = shape.find(([name, check]) => !check(fields[name]));
  return failed ? { ok: false, field: failed[0] } : { ok: true, value: raw as T };
}

/** A Firestore `users/{uid}/rituals` document. */
export const parseRitualDTO = (raw: unknown): ParsedRitual<RitualDTO> => parse(raw, DTO_SHAPE);

/** A Supabase `rituals` row. */
export const parseRitualRow = (raw: unknown): ParsedRitual<RitualRow> => parse(raw, ROW_SHAPE);

/**
 * One report per load for the documents it skipped: the backend, how many, and which fields failed.
 * Never ids or text: a ritual's title is the person's own words. The list goes under
 * `failedChecks`: `fields` is a content key the Sentry scrubber filters (sentryScrubPolicy.ts).
 */
export function reportSkippedRituals(backend: 'firebase' | 'supabase', fields: readonly string[]): void {
  if (fields.length === 0) return;
  reportHandledError('Ritual read-back skipped malformed rows', new Error('ritual read-back: malformed rows'), {
    backend,
    skipped: fields.length,
    failedChecks: [...new Set(fields)].join(','),
  });
}
