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
 * Scope: the message, `logentry`, exception values, `extra`, `tags`, contexts, the request (its
 * body, URL, query string and headers), breadcrumbs (a fetch or http breadcrumb's URL is sanitized
 * as a span's is) and a transaction's spans (GOO-877: descriptions and attributes; a URL keeps its
 * path but loses credentials, sensitive parameters, email addresses and UUIDs). Not
 * scrubbed: `user` (never set; `sendDefaultPii` is off), `fingerprint` and `transaction` (codes
 * and route names) and stack-frame `vars` (React Native captures none).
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
  // An account's email address (GOO-877). Never content a user wrote, but it names them.
  'email',
  // The auth uid (SIM Android launch). Pseudonymous, but it is the key every row a person owns
  // sits under, and Simple Rituals passed it whole into `extra`. Exact key only: `ritualId`,
  // `sourceUid` and the other ids stay readable. A uid in a URL is caught by SENSITIVE_PARAMS.
  'uid',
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
  // An address under any prefix: `userEmail`, `user_email`, `emailAddress` (GOO-877).
  'email',
  'emailaddress',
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
 * cannot backtrack (a regex for the whole value was exponential on a run of backslashes). A match
 * starts only where a hyphenated word does: with a bare `\b`, every word of `a-a-a-…` was a start
 * that scanned to the end of the run, which made the scan quadratic (GOO-877).
 */
const QUOTED_FIELD_START = /(?<![\w-])([A-Za-z_][\w-]*)(["']?)\s*:\s*(["'`])/g;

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

/** A query parameter `scrubUrl` already masked, with more parameters after it. */
const MASKED_PARAM = `${FILTERED}&`;

/**
 * Filter the value of every `<content key>=` to the end of its line (`title=Call Mum`), since
 * nothing else marks where the value ends. An assignment to any other key is left as it is, and so
 * is one `scrubUrl` already masked mid-query (`?email=[Filtered]&page=1`), whose later parameters
 * are each judged on their own.
 */
function redactContentAssignments(text: string): string {
  const pattern = new RegExp(ASSIGNMENT_START.source, 'g');
  let result = '';
  let copied = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (!isContentKey(match[1] as string)) continue;
    const valueStart = match.index + match[0].length;
    if (text.startsWith(MASKED_PARAM, valueStart)) continue;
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

const MAX_EMAIL_LOCAL_CHARS = 64;
const MAX_EMAIL_DOMAIN_CHARS = 253;
const EMAIL_LOCAL_CHAR = /[A-Za-z0-9._%+-]/;
const EMAIL_DOMAIN_CHAR = /[A-Za-z0-9.-]/;
const TOP_LEVEL_DOMAIN = /^[A-Za-z]{2,63}$/;

/** The end of an address's domain starting at `from`, or -1 if it has no dot and letter TLD. */
function emailDomainEnd(text: string, from: number): number {
  let end = from;
  while (end < text.length && end - from < MAX_EMAIL_DOMAIN_CHARS && EMAIL_DOMAIN_CHAR.test(text[end] as string)) end += 1;
  while (end > from && (text[end - 1] === '.' || text[end - 1] === '-')) end -= 1;
  const domain = text.slice(from, end);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && TOP_LEVEL_DOMAIN.test(domain.slice(dot + 1)) ? end : -1;
}

/**
 * Filter every email address (GOO-877): GoTrue's `Email address "a@b.co" is invalid`, a path or a
 * PostgREST filter that quotes one. Found from each `@` by bounded index scans rather than a
 * pattern, so the scan stays linear. `pkg@1.2.3` is kept: its last label is not a TLD.
 */
function redactEmails(text: string): string {
  let result = '';
  let copied = 0;
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    let start = at;
    while (start > copied && at - start < MAX_EMAIL_LOCAL_CHARS && EMAIL_LOCAL_CHAR.test(text[start - 1] as string)) {
      start -= 1;
    }
    const end = start === at ? -1 : emailDomainEnd(text, at + 1);
    if (end === -1) continue;
    result += `${text.slice(copied, start)}${FILTERED}`;
    copied = end;
    at = end - 1;
  }
  return copied === 0 ? text : `${result}${text.slice(copied)}`;
}

/** Redact the content-bearing fragments error text is known to carry, then cap its length. */
export function scrubText(text: string, maxChars: number = MAX_MESSAGE_CHARS): string {
  const scanned = text.length > MAX_SCAN_CHARS ? text.slice(0, MAX_SCAN_CHARS) : text;
  const fields = redactJsonParseSource(redactQuotedFields(redactPostgrestSuffix(scanned)))
    .replace(POSTGRES_FIELD_LINE, `$1: ${FILTERED}`)
    .replace(UNQUOTED_DETAIL, `$1=${FILTERED}`)
    .replace(FIRESTORE_VALUE_DESCRIPTION, `$1: ${FILTERED}`)
    .replace(FAILING_ROW, `Failing row contains (${FILTERED})`);
  const redacted = redactEmails(
    redactContentAssignments(fields).replace(FIRESTORE_DOCUMENT_PATH, `$1/${FILTERED}`),
  );
  if (redacted.length > maxChars) return `${redacted.slice(0, maxChars)}${TRUNCATED}`;
  return scanned === text ? redacted : `${redacted}${TRUNCATED}`;
}

/**
 * Query and fragment parameters whose value identifies a user or grants access (GOO-877), compared
 * after `normalizeKey`. A span's URL keeps its path and every other parameter, so it still says
 * which endpoint was slow.
 */
const SENSITIVE_PARAMS: ReadonlySet<string> = new Set([
  'userid',
  'uid',
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'apikey',
  'key',
  'signature',
  'sig',
  'code',
  'email',
  'phone',
  'password',
  'secret',
]);

/** Suffixes that mark a parameter as sensitive however it is prefixed (`X-Amz-Signature`). */
const SENSITIVE_PARAM_SUFFIXES: readonly string[] = [
  'token',
  'signature',
  'credential',
  'secret',
  'password',
  'apikey',
  // Request headers and their span attributes (`http.request.header.authorization`).
  'authorization',
  'cookie',
];

/** Whether a query parameter or span attribute names a credential or a user's identity. */
export function isSensitiveParam(name: string): boolean {
  const normalized = normalizeKey(name);
  return (
    SENSITIVE_PARAMS.has(normalized) || SENSITIVE_PARAM_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  );
}

/** A parameter name as written in a URL, decoded; one that does not decode is compared as written. */
function decodeParamName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function isFilteredParam(rawName: string): boolean {
  const name = decodeParamName(rawName);
  return isSensitiveParam(name) || isContentKey(name) || normalizeKey(name) === NAME_KEY;
}

/**
 * A UUID, which in these apps is a row id or the auth uid a storage path starts with
 * (`audio/<uid>/<entry>.m4a`). Masked wherever it sits in a URL: it is a stable handle on one
 * user, and Sentry's span grouping parameterises ids anyway, so grouping loses nothing.
 * Fixed-width, so each match attempt looks at no more than 36 characters.
 */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Run `scrub` over at most `MAX_SCAN_CHARS` of `text`, marking a cut. */
function scanCapped(text: string, scrub: (scanned: string) => string): string {
  if (text.length <= MAX_SCAN_CHARS) return scrub(text);
  return `${scrub(text.slice(0, MAX_SCAN_CHARS))}${TRUNCATED}`;
}

function capText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars)}${TRUNCATED}` : text;
}

/**
 * Mask each filtered parameter's value in a query or fragment, with or without its leading `?` or
 * `#` (which `normalizeKey` drops from the first name). One split and one pass: a parameter without
 * `=` is kept as it is.
 */
function maskParams(query: string): string {
  const masked = query.split('&').map((param) => {
    const equals = param.indexOf('=');
    if (equals === -1) return param;
    const name = param.slice(0, equals);
    return isFilteredParam(name) ? `${name}=${FILTERED}` : param;
  });
  return masked.join('&');
}

/** A fragment's parameters; a hash route's (`#/callback?code=…`) are those after its `?`. */
function maskFragment(fragment: string): string {
  const mark = fragment.indexOf('?');
  return mark === -1 ? maskParams(fragment) : `${fragment.slice(0, mark)}${maskParams(fragment.slice(mark))}`;
}

/** Replace the `user:password` before a URL's host. An `@` after the host is the path's. */
function maskUserinfo(url: string): string {
  const scheme = url.indexOf('://');
  if (scheme === -1) return url;
  const hostStart = scheme + 3;
  const slash = url.indexOf('/', hostStart);
  const hostEnd = slash === -1 ? url.length : slash;
  const at = url.lastIndexOf('@', hostEnd - 1);
  return at < hostStart ? url : `${url.slice(0, hostStart)}${FILTERED}@${url.slice(at + 1)}`;
}

/**
 * Sanitize a URL for a span or a transaction request (GOO-877): mask credentials in the authority,
 * every sensitive or content parameter in the query and fragment (an auth redirect's
 * `#access_token=…`), a Firestore document path, every email address and every UUID. The rest of
 * the path and the other parameters stay. Linear: index scans and one split, no backtracking pattern.
 */
export function scrubUrl(url: string): string {
  return scanCapped(url, (scanned) => {
    const hash = scanned.indexOf('#');
    const beforeHash = hash === -1 ? scanned : scanned.slice(0, hash);
    const fragment = hash === -1 ? '' : scanned.slice(hash);
    const mark = beforeHash.indexOf('?');
    const path = mark === -1 ? beforeHash : beforeHash.slice(0, mark);
    const query = mark === -1 ? '' : beforeHash.slice(mark);
    const maskedPath = maskUserinfo(path).replace(FIRESTORE_DOCUMENT_PATH, `$1/${FILTERED}`);
    return redactEmails(`${maskedPath}${maskParams(query)}${maskFragment(fragment)}`.replaceAll(UUID, FILTERED));
  });
}

/** `scrubUrl` for a query string on its own (`http.query`, `url.query`, `request.query_string`). */
export function scrubQueryString(query: string): string {
  return scanCapped(query, (scanned) => redactEmails(maskParams(scanned).replaceAll(UUID, FILTERED)));
}

/** Span attributes holding a whole URL or a path: OpenTelemetry's and the Sentry SDKs' names. */
const URL_KEYS: ReadonlySet<string> = new Set(['urlfull', 'urlpath', 'httptarget']);
/** Span attributes holding a query or a fragment on its own. */
const QUERY_KEYS: ReadonlySet<string> = new Set(['httpquery', 'urlquery', 'querystring', 'httpfragment', 'urlfragment']);

/** Every run of non-space characters: each is a URL or a word, and `scrubUrl` leaves a word alone. */
const NON_SPACE_RUN = /\S+/g;

/** A Postgres SQLSTATE or PostgREST error code, which a `code=` assignment keeps. */
const ERROR_CODE = /^(?:[0-9A-Z]{5}|PGRST\d{3})$/;

/** Where an assigned value ends outside a URL: whitespace or a separator. */
const ASSIGNED_VALUE_END = /[\s&;,)\]]/g;

/**
 * Mask the value of every `<sensitive param>=value` outside a URL query (`auth callback code=abc
 * token=xyz`), up to the next whitespace or separator. An error code is kept: `[code=23502]`.
 */
function redactSensitiveAssignments(text: string): string {
  const pattern = new RegExp(ASSIGNMENT_START.source, 'g');
  const valueEnd = new RegExp(ASSIGNED_VALUE_END.source, 'g');
  let result = '';
  let copied = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (!isFilteredParam(match[1] as string)) continue;
    const valueStart = match.index + match[0].length;
    if (text.startsWith(FILTERED, valueStart)) continue;
    valueEnd.lastIndex = valueStart;
    const end = valueEnd.exec(text)?.index ?? text.length;
    const value = text.slice(valueStart, end);
    if (value === '' || ERROR_CODE.test(value)) continue;
    result += `${text.slice(copied, valueStart)}${FILTERED}`;
    copied = end;
    pattern.lastIndex = end;
  }
  return copied === 0 ? text : `${result}${text.slice(copied)}`;
}

/** A span's description: `GET https://…?token=…`, a route, or a name a capture site chose. */
function scrubSpanDescription(description: string): string {
  return scrubText(
    scanCapped(description, (scanned) => redactSensitiveAssignments(scanned.replaceAll(NON_SPACE_RUN, scrubUrl))),
  );
}

/** A string that holds a URL with parameters, wherever it sits: a referer, a redirect target. */
function looksLikeUrl(text: string): boolean {
  return text.includes('://') || (text.startsWith('/') && (text.includes('?') || text.includes('#')));
}

/**
 * `gen_ai.*` span attributes that name the model or count tokens. Any other `gen_ai` string (the
 * messages, the system instructions, the response text) is the conversation itself.
 */
const GEN_AI_KEPT_SUFFIXES: readonly string[] = ['model', 'system', 'name', 'id', 'type', 'finishreasons'];

function isGenAiContent(normalizedKey: string, value: unknown): boolean {
  if (!normalizedKey.startsWith('genai') || typeof value === 'number' || typeof value === 'boolean') return false;
  return !GEN_AI_KEPT_SUFFIXES.some((suffix) => normalizedKey.endsWith(suffix));
}

type ScrubOptions = {
  readonly maxChars: number;
  /** Whether a bare `name` is content here (everywhere but contexts). */
  readonly filterNames: boolean;
  /**
   * Span attributes and request headers (GOO-877): sensitive keys and `gen_ai` content are
   * filtered too.
   */
  readonly sensitiveKeys: boolean;
  /**
   * Span attributes, request headers and breadcrumb data (GOO-877): a URL or query value is
   * sanitized by `scrubUrl` (under a URL key, rather than redacted as error text), at any depth.
   */
  readonly urls: boolean;
};

const SPAN_DATA_OPTIONS: ScrubOptions = {
  maxChars: MAX_MESSAGE_CHARS,
  filterNames: true,
  sensitiveKeys: true,
  urls: true,
};

const BREADCRUMB_DATA_OPTIONS: ScrubOptions = {
  maxChars: MAX_DATA_STRING_CHARS,
  filterNames: true,
  sensitiveKeys: false,
  urls: true,
};

function isContentKeyIn(key: string, options: ScrubOptions): boolean {
  return isContentKey(key) || (options.filterNames && normalizeKey(key) === NAME_KEY);
}

/** Map entries while keeping the source array when no child changed. */
function mapIfChanged<T>(values: T[], scrub: (value: T) => T): T[];
function mapIfChanged<T>(values: readonly T[], scrub: (value: T) => T): readonly T[];
function mapIfChanged<T>(values: readonly T[], scrub: (value: T) => T): readonly T[] {
  const next = values.map(scrub);
  return next.some((value, index) => value !== values[index]) ? next : values;
}

function scrubArray(
  values: readonly unknown[],
  options: ScrubOptions,
  depth: number,
  seen: WeakSet<object>,
): readonly unknown[] {
  return mapIfChanged(values, (value) => scrubAny(value, options, depth + 1, seen));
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

function isSensitiveKeyIn(key: string, value: unknown, options: ScrubOptions): boolean {
  if (isContentKeyIn(key, options)) return true;
  return options.sensitiveKeys && (isSensitiveParam(key) || isGenAiContent(normalizeKey(key), value));
}

function scrubEntry(key: string, value: unknown, options: ScrubOptions, depth: number, seen: WeakSet<object>): unknown {
  if (value === THREW) return FILTERED;
  if (value != null && isSensitiveKeyIn(key, value, options)) return FILTERED;
  if (options.urls && typeof value === 'string') {
    const normalized = normalizeKey(key);
    if (normalized.endsWith('url') || URL_KEYS.has(normalized)) return capText(scrubUrl(value), options.maxChars);
    if (QUERY_KEYS.has(normalized)) return capText(scrubQueryString(value), options.maxChars);
  }
  return scrubAny(value, options, depth + 1, seen);
}

function scrubString(text: string, options: ScrubOptions): string {
  const scrubbed = scrubText(text, options.maxChars);
  return options.urls && looksLikeUrl(scrubbed) ? scrubUrl(scrubbed) : scrubbed;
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
    const scrubbed = scrubEntry(key, value, options, depth, seen);
    if (scrubbed !== value) changed = true;
    next[key] = scrubbed;
  }
  return changed ? next : record;
}

function scrubAny(value: unknown, options: ScrubOptions, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') return scrubString(value, options);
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
  return scrubAny(value, { maxChars, filterNames, sensitiveKeys: false, urls: false }, 0, new WeakSet());
}

/** Span attributes: everything `scrubData` does, plus sensitive keys and URL sanitizing (GOO-877). */
function scrubSpanData(value: object): unknown {
  return scrubAny(value, SPAN_DATA_OPTIONS, 0, new WeakSet());
}

function scrubOptionalText(text: string | undefined, maxChars: number): string | undefined {
  return typeof text === 'string' ? scrubText(text, maxChars) : text;
}

/**
 * Scrub a breadcrumb's message and data. A fetch, xhr or http breadcrumb's `url`, `http.query` and
 * `http.fragment` are sanitized as a span's are (GOO-877), since every error event carries them.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const message = scrubOptionalText(breadcrumb.message, MAX_MESSAGE_CHARS);
  const data =
    breadcrumb.data && (scrubAny(breadcrumb.data, BREADCRUMB_DATA_OPTIONS, 0, new WeakSet()) as Breadcrumb['data']);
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
  const next = mapIfChanged(values, (entry) => {
    const value = scrubOptionalText(entry.value, MAX_MESSAGE_CHARS);
    return value === entry.value ? entry : { ...entry, value };
  });
  return next === values ? exception : { ...exception, values: next };
}

function scrubLogentry(logentry: Event['logentry']): Event['logentry'] {
  if (!logentry) return logentry;
  const message = scrubOptionalText(logentry.message, MAX_MESSAGE_CHARS);
  const params = logentry.params && (scrubData(logentry.params) as unknown[]);
  if (message === logentry.message && params === logentry.params) return logentry;
  return { ...logentry, message, params };
}

type QueryString = NonNullable<Event['request']>['query_string'];

/** One `[name, value]` pair of a query string in its tuple form. */
function scrubQueryPair(pair: unknown): unknown {
  if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') return pair;
  const [name, value] = pair as [string, unknown];
  if (isFilteredParam(name)) return value == null ? pair : [name, FILTERED];
  if (typeof value !== 'string') return pair;
  const scrubbed = scrubQueryString(value);
  return scrubbed === value ? pair : [name, scrubbed];
}

/** A query string as a string, as `[name, value]` pairs, or as a record. */
function scrubQuery(query: QueryString): QueryString {
  if (typeof query === 'string') return scrubQueryString(query);
  if (!Array.isArray(query)) return query && (scrubSpanData(query) as QueryString);
  return mapIfChanged(query, scrubQueryPair) as QueryString;
}

/**
 * A request's body goes whole; its URL, query string and headers are sanitized as a span's are
 * (GOO-877), since a transaction carries the request it served: `Authorization` and `Cookie` are
 * filtered and a `Referer` loses its credentials.
 */
function scrubRequest(request: Event['request']): Event['request'] {
  if (!request) return request;
  const { data, url, query_string: query, headers } = request;
  const next = {
    ...request,
    data: data === undefined ? data : FILTERED,
    url: typeof url === 'string' ? scrubUrl(url) : url,
    query_string: scrubQuery(query),
    headers: headers && (scrubSpanData(headers) as typeof headers),
  };
  const unchanged =
    next.data === data && next.url === url && next.query_string === query && next.headers === headers;
  return unchanged ? request : next;
}

type Span = NonNullable<Event['spans']>[number];

function scrubSpan(span: Span): Span {
  const description =
    typeof span.description === 'string' ? scrubSpanDescription(span.description) : span.description;
  const data = span.data && (scrubSpanData(span.data) as Span['data']);
  if (description === span.description && data === span.data) return span;
  return { ...span, description, data };
}

/** Each span's description and attributes (GOO-877). A transaction carries its child spans here. */
function scrubSpans(spans: Event['spans']): Event['spans'] {
  if (!spans) return spans;
  return mapIfChanged(spans, scrubSpan);
}

/**
 * Contexts are redacted but not capped, so a React component stack survives whole. The trace
 * context's `data` is the root span's attributes, so it gets the span treatment as well (GOO-877).
 */
function scrubContexts(contexts: Event['contexts']): Event['contexts'] {
  if (!contexts) return contexts;
  const trace = contexts.trace;
  if (!trace?.data) return scrubData(contexts, Infinity, false) as Event['contexts'];
  // The root span's attributes get only the span treatment: the generic pass would read a URL's
  // `title=` as a content assignment and drop every parameter after it.
  const { data: traceData, ...traceRest } = trace;
  const others = { ...contexts, trace: traceRest };
  const scrubbed = scrubData(others, Infinity, false) as typeof others;
  const data = scrubSpanData(traceData) as typeof traceData;
  if (scrubbed === others && data === traceData) return contexts;
  return { ...scrubbed, trace: { ...scrubbed.trace, data } } as Event['contexts'];
}

function scrubBreadcrumbs(breadcrumbs: Event['breadcrumbs']): Event['breadcrumbs'] {
  if (!breadcrumbs) return breadcrumbs;
  return mapIfChanged(breadcrumbs, scrubBreadcrumb);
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
  'spans',
] as const;

/**
 * Scrub everything in an event that can carry content: the message, `logentry`, exception values,
 * `extra`, tags, contexts, the request, breadcrumbs and a transaction's spans. Context strings are
 * redacted but not capped, so a React component stack survives whole; the SDK's own contexts
 * (device, os, app, trace) carry no key on the denylist.
 */
export function scrubEvent<E extends Event>(event: E): E {
  const next: E = {
    ...event,
    message: scrubOptionalText(event.message, MAX_MESSAGE_CHARS),
    logentry: scrubLogentry(event.logentry),
    exception: scrubException(event.exception),
    extra: event.extra && (scrubData(event.extra) as E['extra']),
    tags: event.tags && (scrubData(event.tags, MAX_DATA_STRING_CHARS, false) as E['tags']),
    contexts: scrubContexts(event.contexts),
    request: scrubRequest(event.request),
    spans: scrubSpans(event.spans),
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
 * error. Fails closed: an error event that cannot be scrubbed is cut down to `failClosedEvent`, and
 * one that cannot even be cut down is dropped. A transaction is dropped outright: without its spans
 * and trace context it is not one, and ingest would reject it after the send.
 */
export function scrubEventSafely<E extends Event>(event: E): E | null {
  try {
    return scrubEvent(event);
  } catch {
    try {
      if (event.type === 'transaction') return null;
      return failClosedEvent(event);
    } catch {
      return null;
    }
  }
}
