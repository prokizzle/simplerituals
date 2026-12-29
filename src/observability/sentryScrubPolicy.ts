/**
 * Sentry field policy: keys whose values are user content or credentials.
 * Keep this module in parity across GoodParts, BecomingOne, Simple Rituals, and the worker.
 */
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
  // The meditation apps (BecomingOne and another app that shares its scrubber): the moods on a
  // reflection, the intentions chosen in onboarding and a dialogue with a part. Reflections,
  // meditation and session notes and journal prompts are caught by the suffixes below.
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
export const NAME_KEY = 'name';

export function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Whether a key names user content, so its value must not leave the device. */
export function isContentKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return (
    CONTENT_KEYS.has(normalized) || CONTENT_KEY_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  );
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

