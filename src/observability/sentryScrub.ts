/**
 * Content scrubbing for Simple Rituals' Sentry events and breadcrumbs (SIM-237, port of GOO-865).
 *
 * A ritual is something a person chose to do every day and named themselves ("Call Mum",
 * "Take my meds"), so a ritual's name and subtitle, the rituals they kept and any note on a
 * completion are private. None of it may reach Sentry, a third party that keeps events for 90 days.
 * The capture sites send codes, steps and ids, but content could still get there:
 *
 * - Firestore errors. They quote document paths (`users/<uid>/rituals/<id>`), and a thrown value
 *   passed whole into `extra` carries whatever fields it was given.
 * - PostgREST errors from the Supabase backend. `details` quotes the failing row (`Failing row
 *   contains (...)`), so a constraint violation on `rituals` would quote the ritual's title.
 * - Error messages, which the SDK repeats in the `sentry.exception` breadcrumb, and touch
 *   breadcrumbs, whose `path` records each touched component's name and accessibility label.
 * - Anything a future capture site adds. A denylist at the boundary catches the key names content
 *   travels under, whoever writes the call.
 *
 * A copy of `apps/goodparts/src/services/sentryScrub.ts`; the monorepo has no shared package
 * (dependencies are not hoisted). Below the header the two are identical but for quote style,
 * which the parity test in sentryScrub.test.ts checks, so a key goes into the GoodParts copy (and
 * the worker's and BecomingOne's) first.
 *
 * Every function returns its input unchanged (the same reference) when there was nothing to
 * scrub, and a new object otherwise. Nothing is mutated.
 *
 * Scope: the message, `logentry`, exception values, `extra`, `tags`, contexts, request data and
 * breadcrumbs. Not scrubbed: `user` (never set; `sendDefaultPii` is off), `fingerprint` and
 * `transaction` (codes and route names), stack-frame `vars` (React Native captures none) and span
 * descriptions (HTTP methods and URLs with ids).
 */
import type { Breadcrumb, Event } from '@sentry/core';

/** What a scrubbed value is replaced with; the string Sentry's own scrubbers use. */
export const FILTERED = '[Filtered]';

/** Longest string kept in `extra` or breadcrumb data. Enough for an id, a code or an OS error. */
export const MAX_DATA_STRING_CHARS = 256;

/** Longest event message, exception value or breadcrumb message kept. */
export const MAX_MESSAGE_CHARS = 512;

/**
 * Longest stretch of any one string the redaction patterns look at. Past it the string is cut
 * before it is scanned, so a huge value cannot stall `beforeSend` (the patterns are linear, but
 * contexts are otherwise uncapped). A component stack is a few kilobytes.
 */
export const MAX_SCAN_CHARS = 16_384;

/** Nesting beyond this is replaced whole rather than walked. */
const MAX_DEPTH = 8;

const TRUNCATED = '…[truncated]';
const CIRCULAR = '[Circular]';

/**
 * Keys whose value is, or can be, user content. Compared after `normalizeKey`, so
 * `cleaned_transcript`, `cleanedTranscript` and `CLEANED-TRANSCRIPT` are one entry.
 */
const CONTENT_KEYS: ReadonlySet<string> = new Set([
  // Postgres / PostgREST error payloads: `details` quotes failing rows, `hint` can quote values,
  // `where` and `internal_query` can quote the input a cast failed on.
  'details',
  'detail',
  'hint',
  'where',
  'internalquery',
  // Journal entries and what the pipeline derives from them.
  'text',
  'content',
  'journal',
  'journaltext',
  'entrytext',
  'transcript',
  'cleanedtranscript',
  'rawtranscript',
  'summary',
  'insight',
  'reflection',
  'quote',
  'excerpt',
  'note',
  'notes',
  'title',
  'titles',
  'theme',
  'themes',
  'emotion',
  'emotions',
  'feeling',
  'feelings',
  'label',
  'labels',
  // Prompts, and the questions and answers a take responds to.
  'prompt',
  'prompts',
  'prompttext',
  'question',
  'questions',
  'answer',
  'answers',
  // Letters and who they are to.
  'letter',
  'lettertext',
  'addressee',
  'addresseename',
  'recipient',
  'recipientname',
  // Parts and people: their names and descriptions. A bare `name` is handled by NAME_KEY.
  'partname',
  'partnames',
  'personname',
  'personnames',
  'names',
  'displayname',
  'firstname',
  'lastname',
  'fullname',
  'nickname',
  'description',
  // LLM traffic and raw HTTP bodies.
  'messages',
  'input',
  'output',
  'completion',
  'systemprompt',
  'body',
  'rawbody',
  // The meditation apps (BecomingOne and Shanks Awareness, BOI-25): the moods on a reflection, the
  // intentions chosen in onboarding and a dialogue with a part. Reflections, meditation and
  // session notes and journal prompts are caught by the suffixes below.
  'mood',
  'moods',
  'intention',
  'intentions',
  'dialogue',
  'dialogues',
  // Simple Rituals (SIM-237): a ritual's name and subtitle (`title`/`subtitle` in Firestore and
  // Supabase, `n`/`sub` on the in-memory ritual) and a whole ritual. Completion notes need no
  // entry: the `note`/`notes` suffixes catch them. Firestore, which Simple Rituals, BecomingOne
  // and GoodParts' legacy data share: a document's `fields` and the typed values its REST form
  // quotes, and the `customData` a FirebaseError carries (an auth error's holds tokens and the
  // account email).
  'ritual',
  'rituals',
  'ritualname',
  'ritualnames',
  'ritualtitle',
  'ritualtitles',
  'n',
  'sub',
  'subtitle',
  'subtitles',
  'document',
  'documents',
  'documentdata',
  'fields',
  'stringvalue',
  'referencevalue',
  'customdata',
]);

/**
 * Suffixes that mark a key as content however it is prefixed (`short_summary`, `part_description`,
 * `response_body`, `lesson_reflection`, `session_notes`, `journal_prompts`). Deliberately not
 * `text`, which would catch `context`.
 */
const CONTENT_KEY_SUFFIXES: readonly string[] = [
  'transcript',
  'summary',
  'description',
  'prompt',
  'prompts',
  'question',
  'answer',
  'body',
  'reflection',
  'reflections',
  'note',
  'notes',
];

/**
 * `parts.name`, `persons.name`, `entry_parts.name` and `entry_persons.name` hold what a user
 * called a part or a person, so a bare `name` is content in `extra`, `logentry` params and
 * breadcrumb data. Not in contexts, where the SDK's own `os.name`, `device.name` and
 * `runtime.name` live, nor in tags; and an Error's `name` is its class, which is kept. The cost:
 * a touch breadcrumb's `path` loses its component names, which its message still carries.
 */
const NAME_KEY = 'name';

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Whether a key names user content, so its value must not leave the device. */
export function isContentKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return (
    CONTENT_KEYS.has(normalized) || CONTENT_KEY_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  );
}

/** The bracketed suffix `fromPostgrestError` appends: ` [code=… details=… hint=…]`. */
const POSTGREST_SUFFIX_START = /\s\[(?:code|details|hint)=/;
const POSTGREST_CODE = /\[code=([^\s\]]+)/;
const POSTGREST_CONTENT_FIELD = /\b(?:details|hint)=/;

/**
 * Drop `details` and `hint` from a PostgREST suffix, keeping the code. Everything after the
 * suffix starts goes with them, because `details` can itself contain `]` and there is no telling
 * where it ends. A code-only suffix is left alone, so rejection codes stay readable.
 */
function redactPostgrestSuffix(text: string): string {
  const start = text.search(POSTGREST_SUFFIX_START);
  if (start < 0) return text;
  const tail = text.slice(start);
  if (!POSTGREST_CONTENT_FIELD.test(tail)) return text;
  const code = POSTGREST_CODE.exec(tail)?.[1];
  const kept = code ? ` [code=${code}]` : '';
  return `${text.slice(0, start)}${kept} [details ${FILTERED}]`;
}

/**
 * Where a quoted field starts: `detail: '`, `"text":"`, `hint: "`, as util.inspect or JSON renders
 * an object. Only the opening is matched; the value's end is found by `closingQuote`, which
 * cannot backtrack (a regex for the whole value was exponential on a run of backslashes).
 */
const QUOTED_FIELD_START = /\b([A-Za-z_][\w-]*)(["']?)\s*:\s*(["'`])/g;

/** Index of the quote closing a value that opened just before `from`, or -1 if it never closes. */
function closingQuote(text: string, from: number, quote: string): number {
  for (let index = from; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') index += 1;
    else if (char === quote) return index;
  }
  return -1;
}

/**
 * Filter the value of every quoted field whose key is on the denylist. An unterminated value is
 * filtered to the end of the text. A field with any other key is left as it is, and the search
 * goes on inside its value, where a nested field may sit.
 */
function redactQuotedFields(text: string): string {
  const pattern = new RegExp(QUOTED_FIELD_START.source, 'g');
  let result = '';
  let copied = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    // All three groups always take part in a match; the casts only tell the compiler so.
    const [opening, key, keyQuote, quote] = match as unknown as [string, string, string, string];
    if (!isContentKey(key)) continue;
    const close = closingQuote(text, match.index + opening.length, quote);
    const end = close < 0 ? text.length : close + 1;
    result += `${text.slice(copied, match.index)}${key}${keyQuote}: '${FILTERED}'`;
    copied = end;
    pattern.lastIndex = end;
  }
  return copied === 0 ? text : `${result}${text.slice(copied)}`;
}

/**
 * Unquoted fields: Postgres' own `DETAIL:  Failing row contains (…)` lines (and `HINT`, `WHERE`,
 * `QUERY`), and a bare `detail=`/`hint=` outside a PostgREST suffix. Each runs to the end of its
 * line, since nothing else marks where the value ends. A quoted value is `redactQuotedFields`'s.
 */
const POSTGRES_FIELD_LINE = /\b(DETAIL|HINT|WHERE|QUERY):(?![ \t]*["'`])[^\n]*/g;
const UNQUOTED_DETAIL = /\b(detail|details|hint)=(?![ \t]*["'`])[^\n]*/gi;

/**
 * Firestore's description of a value it rejected (`Data must be an object, but it was: "Call
 * Mum"`, `Unsupported field value: …`), up to the ` (found in field …)` that names where it sat,
 * or else to the end of its line; and a bare `Failing row contains (…)` outside a `DETAIL` line,
 * to the end of its line. The lookahead is a fixed string, so the scan stays linear.
 */
const FIRESTORE_VALUE_DESCRIPTION = /\b(but it was|Unsupported field value):(?:(?! \(found in )[^\n])*/g;
const FAILING_ROW = /\bFailing row contains \([^\n]*/g;

/**
 * Where an unquoted or quoted `key=value` starts. The key has no hyphen, so a match can only start
 * at the beginning of a word and the scan stays linear.
 */
const ASSIGNMENT_START = /\b([A-Za-z_]\w*)=/g;

/**
 * Filter the value of every `<content key>=` to the end of its line (`title=Call Mum`), since
 * nothing else marks where the value ends. An assignment to any other key is left as it is.
 */
function redactContentAssignments(text: string): string {
  const pattern = new RegExp(ASSIGNMENT_START.source, 'g');
  let result = '';
  let copied = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (!isContentKey(match[1] as string)) continue;
    const valueStart = match.index + match[0].length;
    const lineEnd = text.indexOf('\n', valueStart);
    const end = lineEnd === -1 ? text.length : lineEnd;
    result += `${text.slice(copied, valueStart)}${FILTERED}`;
    copied = end;
    pattern.lastIndex = end;
  }
  return copied === 0 ? text : `${result}${text.slice(copied)}`;
}

/** V8's `Unexpected token 'x', "<source>"... is not valid JSON` quotes the text it was parsing. */
const JSON_PARSE_TAIL = /"(?:\.\.\.)? is not valid JSON/g;

/**
 * Filter from the first `"` to the last `"… is not valid JSON`, the quoted source. Found with two
 * linear scans rather than one `"[\s\S]*"` pattern, which backtracked quadratically.
 */
function redactJsonParseSource(text: string): string {
  let tail: RegExpExecArray | null = null;
  const pattern = new RegExp(JSON_PARSE_TAIL.source, 'g');
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) tail = match;
  if (!tail) return text;
  const open = text.indexOf('"');
  if (open >= tail.index) return text;
  const end = tail.index + tail[0].length;
  return `${text.slice(0, open)}"${FILTERED}" is not valid JSON${text.slice(end)}`;
}

/**
 * Firestore document paths, which Firestore errors quote (`No document to update: projects/…/
 * documents/users/<uid>/rituals/<id>`, `… but users/<uid>/rituals has 3`). Everything after
 * `documents/` or `users/` up to whitespace, a quote or a bracket goes, the user id with it.
 * One character class and no nesting, so the scan is linear.
 */
const FIRESTORE_DOCUMENT_PATH = /\b(documents|users)\/[^\s'"`,;()[\]{}<>]+/g;

/** Redact the content-bearing fragments error text is known to carry, then cap its length. */
export function scrubText(text: string, maxChars: number = MAX_MESSAGE_CHARS): string {
  const scanned = text.length > MAX_SCAN_CHARS ? text.slice(0, MAX_SCAN_CHARS) : text;
  const fields = redactJsonParseSource(redactQuotedFields(redactPostgrestSuffix(scanned)))
    .replace(POSTGRES_FIELD_LINE, `$1: ${FILTERED}`)
    .replace(UNQUOTED_DETAIL, `$1=${FILTERED}`)
    .replace(FIRESTORE_VALUE_DESCRIPTION, `$1: ${FILTERED}`)
    .replace(FAILING_ROW, `Failing row contains (${FILTERED})`);
  const redacted = redactContentAssignments(fields).replace(FIRESTORE_DOCUMENT_PATH, `$1/${FILTERED}`);
  if (redacted.length > maxChars) return `${redacted.slice(0, maxChars)}${TRUNCATED}`;
  return scanned === text ? redacted : `${redacted}${TRUNCATED}`;
}

type ScrubOptions = {
  readonly maxChars: number;
  /** Whether a bare `name` is content here (everywhere but contexts). */
  readonly filterNames: boolean;
};

function isContentKeyIn(key: string, options: ScrubOptions): boolean {
  return isContentKey(key) || (options.filterNames && normalizeKey(key) === NAME_KEY);
}

function scrubArray(
  values: readonly unknown[],
  options: ScrubOptions,
  depth: number,
  seen: WeakSet<object>,
): readonly unknown[] {
  const next = values.map((value) => scrubAny(value, options, depth + 1, seen));
  return next.some((value, index) => value !== values[index]) ? next : values;
}

/** What `readProperty` returns for a property whose getter threw. */
const THREW: unique symbol = Symbol('threw');

/** Read one property; a getter that throws is filtered rather than failing the whole scrub. */
function readProperty(record: object, key: string): unknown {
  try {
    return (record as Record<string, unknown>)[key];
  } catch {
    return THREW;
  }
}

function scrubRecord(
  record: object,
  options: ScrubOptions,
  depth: number,
  seen: WeakSet<object>,
): object {
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    const value = readProperty(record, key);
    const scrubbed =
      value === THREW || (isContentKeyIn(key, options) && value != null)
        ? FILTERED
        : scrubAny(value, options, depth + 1, seen);
    if (scrubbed !== value) changed = true;
    next[key] = scrubbed;
  }
  return changed ? next : record;
}

function scrubAny(value: unknown, options: ScrubOptions, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') return scrubText(value, options.maxChars);
  if (typeof value !== 'object' || value === null) return value;
  if (depth > MAX_DEPTH) return FILTERED;
  if (seen.has(value)) return CIRCULAR;
  seen.add(value);
  if (Array.isArray(value)) return scrubArray(value, options, depth, seen);
  if (value instanceof Error) {
    // Sentry would normalise an Error in `extra` to its name, message and own properties anyway;
    // doing it here lets the message and properties be scrubbed on the way. `name` is the
    // Error's class, so it is kept even where a bare `name` is otherwise content.
    return {
      ...scrubRecord(value, options, depth, seen),
      name: value.name,
      message: scrubText(value.message, options.maxChars),
    };
  }
  return scrubRecord(value, options, depth, seen);
}

/**
 * Scrub arbitrary data: content keys filtered at any depth, strings redacted and capped. A bare
 * `name` is filtered too unless `filterNames` is false (for contexts, where the SDK uses it).
 */
export function scrubData(
  value: unknown,
  maxChars: number = MAX_DATA_STRING_CHARS,
  filterNames: boolean = true,
): unknown {
  return scrubAny(value, { maxChars, filterNames }, 0, new WeakSet());
}

function scrubOptionalText(text: string | undefined, maxChars: number): string | undefined {
  return typeof text === 'string' ? scrubText(text, maxChars) : text;
}

/** Scrub a breadcrumb's message and data. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const message = scrubOptionalText(breadcrumb.message, MAX_MESSAGE_CHARS);
  const data = breadcrumb.data && (scrubData(breadcrumb.data) as Breadcrumb['data']);
  if (message === breadcrumb.message && data === breadcrumb.data) return breadcrumb;
  return { ...breadcrumb, message, data };
}

/**
 * `scrubBreadcrumb` that never throws, for `beforeBreadcrumb`: the SDK does not catch there, so a
 * throw would reach whoever added the breadcrumb. A breadcrumb that cannot be scrubbed is dropped.
 */
export function scrubBreadcrumbSafely(breadcrumb: Breadcrumb): Breadcrumb | null {
  try {
    return scrubBreadcrumb(breadcrumb);
  } catch {
    return null;
  }
}

function scrubException(exception: Event['exception']): Event['exception'] {
  const values = exception?.values;
  if (!values) return exception;
  const next = values.map((entry) => {
    const value = scrubOptionalText(entry.value, MAX_MESSAGE_CHARS);
    return value === entry.value ? entry : { ...entry, value };
  });
  return next.some((entry, index) => entry !== values[index]) ? { ...exception, values: next } : exception;
}

function scrubLogentry(logentry: Event['logentry']): Event['logentry'] {
  if (!logentry) return logentry;
  const message = scrubOptionalText(logentry.message, MAX_MESSAGE_CHARS);
  const params = logentry.params && (scrubData(logentry.params) as unknown[]);
  if (message === logentry.message && params === logentry.params) return logentry;
  return { ...logentry, message, params };
}

function scrubRequest(request: Event['request']): Event['request'] {
  if (request?.data === undefined) return request;
  return { ...request, data: FILTERED };
}

function scrubBreadcrumbs(breadcrumbs: Event['breadcrumbs']): Event['breadcrumbs'] {
  if (!breadcrumbs) return breadcrumbs;
  const next = breadcrumbs.map(scrubBreadcrumb);
  return next.some((crumb, index) => crumb !== breadcrumbs[index]) ? next : breadcrumbs;
}

const SCRUBBED_FIELDS = [
  'message',
  'logentry',
  'exception',
  'extra',
  'tags',
  'contexts',
  'request',
  'breadcrumbs',
] as const;

/**
 * Scrub everything in an event that can carry content: the message, `logentry`, exception values,
 * `extra`, tags, contexts, request data and breadcrumbs. Context strings are redacted but not
 * capped, so a React component stack survives whole; the SDK's own contexts (device, os, app,
 * trace) carry no key on the denylist.
 */
export function scrubEvent<E extends Event>(event: E): E {
  const next: E = {
    ...event,
    message: scrubOptionalText(event.message, MAX_MESSAGE_CHARS),
    logentry: scrubLogentry(event.logentry),
    exception: scrubException(event.exception),
    extra: event.extra && (scrubData(event.extra) as E['extra']),
    tags: event.tags && (scrubData(event.tags, MAX_DATA_STRING_CHARS, false) as E['tags']),
    contexts: event.contexts && (scrubData(event.contexts, Infinity, false) as E['contexts']),
    request: scrubRequest(event.request),
    breadcrumbs: scrubBreadcrumbs(event.breadcrumbs),
  };
  return SCRUBBED_FIELDS.some((field) => next[field] !== event[field]) ? next : event;
}

/**
 * What is left of an event that could not be scrubbed: its identity, level and release, and each
 * exception's type and stack with the value filtered. Enough to see that something failed and
 * where, and nothing that could carry content.
 */
function failClosedEvent<E extends Event>(event: E): E {
  const values = event.exception?.values?.map((entry) => ({
    type: entry.type,
    value: FILTERED,
    stacktrace: entry.stacktrace,
    mechanism: entry.mechanism && { type: entry.mechanism.type, handled: entry.mechanism.handled },
  }));
  const minimal: Event = {
    event_id: event.event_id,
    type: event.type,
    timestamp: event.timestamp,
    level: event.level,
    platform: event.platform,
    environment: event.environment,
    release: event.release,
    dist: event.dist,
    sdk: event.sdk,
    debug_meta: event.debug_meta,
    message: event.message === undefined ? undefined : FILTERED,
    exception: values && { values },
  };
  return minimal as E;
}

/**
 * `scrubEvent` that never throws, for `beforeSend` and `beforeSendTransaction`. A value with a
 * throwing getter or Proxy trap would otherwise make the SDK drop the event silently, losing a real
 * error. Fails closed: an event that cannot be scrubbed is cut down to `failClosedEvent`, and one
 * that cannot even be cut down is dropped.
 */
export function scrubEventSafely<E extends Event>(event: E): E | null {
  try {
    return scrubEvent(event);
  } catch {
    try {
      return failClosedEvent(event);
    } catch {
      return null;
    }
  }
}
