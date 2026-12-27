/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Breadcrumb, Event } from '@sentry/core';
import {
  FILTERED,
  MAX_DATA_STRING_CHARS,
  MAX_MESSAGE_CHARS,
  MAX_SCAN_CHARS,
  isContentKey,
  isSensitiveParam,
  scrubBreadcrumb,
  scrubBreadcrumbSafely,
  scrubData,
  scrubEvent,
  scrubEventSafely,
  scrubQueryString,
  scrubText,
  scrubUrl,
} from './sentryScrub';

const JOURNAL = 'I told my sister I was scared of the part that keeps me quiet';

describe('isContentKey', () => {
  it.each([
    'details',
    'detail',
    'hint',
    'text',
    'content',
    'transcript',
    'cleaned_transcript',
    'cleanedTranscript',
    'raw_transcript',
    'summary',
    'question',
    'answer',
    'letter',
    'letter_text',
    'addressee',
    'addressee_name',
    'part_name',
    'personName',
    'part_description',
    'prompt',
    'prompt_text',
    'messages',
    'body',
    'requestBody',
    'response_body',
    'entry_text',
    'short_summary',
    'title',
    'themes',
    'emotions',
    'feelings',
    'label',
    'display_name',
    'partNames',
    'person_names',
    'names',
    'where',
    'internal_query',
    'reflection',
    'reflections',
    'lesson_reflection',
    'mood',
    'moods',
    'intention',
    'intentions',
    'meditation_note',
    'meditationNotes',
    'session_note',
    'sessionNotes',
    'journal_prompt',
    'journalPrompts',
    'dialogue',
    'dialogues',
    'meditationNote',
    'session_notes',
    'email',
    'ritual',
    'rituals',
    'ritual_name',
    'ritualTitle',
    'n',
    'sub',
    'subtitle',
    'completion_note',
    'completionNotes',
    'fields',
    'document',
    'stringValue',
    'customData',
  ])('treats %s as content', (key) => {
    expect(isContentKey(key)).toBe(true);
  });

  it.each(['code', 'flow', 'reason', 'status', 'context', 'name', 'message', 'bodySnippet', 'entryId'])(
    'leaves %s alone',
    (key) => {
      expect(isContentKey(key)).toBe(false);
    },
  );
});

describe('scrubText', () => {
  it('keeps the code of a PostgREST detail suffix and drops details and hint', () => {
    const message = `null value in column "x" [code=23502 details=Failing row contains (${JOURNAL}). hint=check it]`;

    expect(scrubText(message)).toBe(`null value in column "x" [code=23502] [details ${FILTERED}]`);
  });

  it('drops a suffix that carries details but no code, including a bracket inside details', () => {
    expect(scrubText(`save failed [details=Failing row contains (a], ${JOURNAL})]`)).toBe(
      `save failed [details ${FILTERED}]`,
    );
  });

  it('leaves a code-only suffix as it is, so rejection codes still read', () => {
    expect(scrubText('trial_exhausted [code=P0001]')).toBe('trial_exhausted [code=P0001]');
  });

  it('filters quoted detail and hint values in inspected or JSON errors', () => {
    const inspected = `PostgresError: violates { detail: 'Failing row contains (${JOURNAL})', hint: "look", code: '23514' }`;
    const json = `{"detail":"Failing row contains (${JOURNAL})","code":"23514"}`;

    expect(scrubText(inspected)).toBe(
      `PostgresError: violates { detail: '${FILTERED}', hint: '${FILTERED}', code: '23514' }`,
    );
    expect(scrubText(json)).toBe(`{"detail": '${FILTERED}',"code":"23514"}`);
  });

  it('filters every denylisted key in JSON or inspect form, leaving other keys', () => {
    expect(scrubText(`{"text":"${JOURNAL}","code":"1"}`)).toBe(`{"text": '${FILTERED}',"code":"1"}`);
    expect(scrubText(`{ where: 'JSON data, line 1: ${JOURNAL}', code: '22P02' }`)).toBe(
      `{ where: '${FILTERED}', code: '22P02' }`,
    );
    expect(scrubText(`{"error":"x","title":\`${JOURNAL}\`}`)).toBe(`{"error":"x","title": '${FILTERED}'}`);
    expect(scrubText(`{ DETAIL: "${JOURNAL}" }`)).toBe(`{ DETAIL: '${FILTERED}' }`);
  });

  it('honours escaped quotes inside a filtered value', () => {
    expect(scrubText(String.raw`{ detail: 'it\'s ${JOURNAL}', code: '1' }`)).toBe(`{ detail: '${FILTERED}', code: '1' }`);
  });

  it('filters an unterminated quoted value to the end', () => {
    expect(scrubText(`boom { detail: 'Failing row contains (${JOURNAL}`)).toBe(`boom { detail: '${FILTERED}'`);
  });

  it('filters Postgres DETAIL/HINT lines and bare detail= fields to the end of the line', () => {
    const server = `new row violates check constraint\nDETAIL:  Failing row contains (${JOURNAL}).\nHINT: x`;

    expect(scrubText(server)).toBe(`new row violates check constraint\nDETAIL: ${FILTERED}\nHINT: ${FILTERED}`);
    expect(scrubText(`failed detail=${JOURNAL}\nnext`)).toBe(`failed detail=${FILTERED}\nnext`);
    expect(scrubText(`failed HINT=${JOURNAL}`)).toBe(`failed HINT=${FILTERED}`);
  });

  it('drops a PostgREST suffix that carries only a hint', () => {
    expect(scrubText('x [code=P0001 hint=my words]')).toBe(`x [code=P0001] [details ${FILTERED}]`);
  });

  it('stays fast on an unterminated quote followed by a run of backslashes', () => {
    const hostile = `detail: "${'\\'.repeat(60)}`;
    const started = Date.now();

    expect(scrubText(hostile)).toBe(`detail: '${FILTERED}'`);
    expect(Date.now() - started).toBeLessThan(250);
  });

  it('stays fast on a large quote-heavy string', () => {
    const hostile = '"a",'.repeat(25_000);
    const started = Date.now();

    scrubText(hostile, Infinity);
    scrubText(`${hostile} is not valid JSON`, Infinity);

    expect(Date.now() - started).toBeLessThan(500);
  });

  it('scans no further than MAX_SCAN_CHARS, marking the cut', () => {
    expect(MAX_SCAN_CHARS).toBe(16_384);
    const long = 'z'.repeat(MAX_SCAN_CHARS + 5);

    expect(scrubText(long, Infinity)).toBe(`${'z'.repeat(MAX_SCAN_CHARS)}…[truncated]`);
  });

  it('leaves a quote that only closes a JSON.parse message alone', () => {
    expect(scrubText('" is not valid JSON')).toBe('" is not valid JSON');
  });

  it('filters the source fragment a JSON.parse error quotes', () => {
    expect(scrubText(`Unexpected token 'I', "${JOURNAL}"... is not valid JSON`)).toBe(
      `Unexpected token 'I', "${FILTERED}" is not valid JSON`,
    );
  });

  it('truncates past the limit and leaves shorter text untouched', () => {
    const long = 'x'.repeat(MAX_MESSAGE_CHARS + 10);

    expect(scrubText(long)).toBe(`${'x'.repeat(MAX_MESSAGE_CHARS)}…[truncated]`);
    expect(scrubText('short', 3)).toBe('sho…[truncated]');
    expect(scrubText('plain message')).toBe('plain message');
  });
});

describe('scrubData', () => {
  it('filters content keys at any depth and truncates long strings', () => {
    const input = {
      code: '23502',
      details: `Failing row contains (${JOURNAL})`,
      hint: 'x',
      nested: { thrown: { message: 'boom', transcript: JOURNAL }, list: [{ summary: JOURNAL }, 3] },
      long: 'y'.repeat(MAX_DATA_STRING_CHARS + 1),
      missing: null,
      unset: undefined,
    };

    expect(scrubData(input)).toEqual({
      code: '23502',
      details: FILTERED,
      hint: FILTERED,
      nested: { thrown: { message: 'boom', transcript: FILTERED }, list: [{ summary: FILTERED }, 3] },
      long: `${'y'.repeat(MAX_DATA_STRING_CHARS)}…[truncated]`,
      missing: null,
      unset: undefined,
    });
  });

  it('returns the same reference when nothing needed scrubbing', () => {
    const input = { code: '42501', count: 2, flags: [true, 'ok'], when: new Date(0) };

    expect(scrubData(input)).toBe(input);
    expect(scrubData(input.flags)).toBe(input.flags);
    expect(scrubData(7)).toBe(7);
  });

  it('never mutates its input', () => {
    const input = { details: 'secret', inner: { text: 'secret' } };

    scrubData(input);

    expect(input).toEqual({ details: 'secret', inner: { text: 'secret' } });
  });

  it('flattens an Error into its name, a scrubbed message and scrubbed own properties', () => {
    const pgError = Object.assign(new Error(`bad row [code=23502 details=${JOURNAL}]`), {
      code: '23502',
      details: JOURNAL,
      hint: 'h',
    });

    expect(scrubData({ thrown: pgError })).toEqual({
      thrown: {
        name: 'Error',
        message: `bad row [code=23502] [details ${FILTERED}]`,
        code: '23502',
        details: FILTERED,
        hint: FILTERED,
      },
    });
  });

  it('cuts cycles and very deep nesting instead of recursing forever', () => {
    const cyclic: Record<string, unknown> = { code: 'a' };
    cyclic.self = cyclic;
    let deep: Record<string, unknown> = { leaf: 'x' };
    for (let i = 0; i < 12; i += 1) deep = { next: deep };

    expect(scrubData(cyclic)).toEqual({ code: 'a', self: '[Circular]' });
    expect(JSON.stringify(scrubData(deep))).toContain(FILTERED);
  });
});

describe('scrubData: names, limits and hostile values (GOO-865)', () => {
  it('filters a bare name in extra-like data, but keeps an Error class name', () => {
    const part = { id: 'p1', name: 'The Critic', title: 'x', emotions: ['fear'] };
    const pgError = Object.assign(new Error('boom'), { name: 'PostgresError' });

    expect(scrubData({ part, thrown: pgError })).toEqual({
      part: { id: 'p1', name: FILTERED, title: FILTERED, emotions: FILTERED },
      thrown: { name: 'PostgresError', message: 'boom' },
    });
  });

  it('keeps a bare name where names are not content', () => {
    const contexts = { os: { name: 'iOS' } };

    expect(scrubData(contexts, Infinity, false)).toBe(contexts);
  });

  it('cuts a data string at exactly MAX_DATA_STRING_CHARS', () => {
    const exact = 'a'.repeat(MAX_DATA_STRING_CHARS);

    expect(scrubData({ s: exact })).toEqual({ s: exact });
    expect(scrubData({ s: `${exact}b` })).toEqual({ s: `${exact}…[truncated]` });
  });

  it('leaves a null or undefined content key as it is', () => {
    const input = { details: null, text: undefined };

    expect(scrubData(input)).toBe(input);
  });

  it('filters a property whose getter throws instead of throwing', () => {
    const input = {
      code: 'a',
      get details(): string {
        throw new Error('no');
      },
      get other(): string {
        throw new Error('no');
      },
    };

    expect(scrubData(input)).toEqual({ code: 'a', details: FILTERED, other: FILTERED });
  });
});

describe('scrubBreadcrumb', () => {
  it('scrubs the message and the data', () => {
    const crumb: Breadcrumb = {
      category: 'sentry.exception',
      message: `save failed [code=23502 details=${JOURNAL}]`,
      data: { flow: 'submit', text: JOURNAL },
    };

    expect(scrubBreadcrumb(crumb)).toEqual({
      category: 'sentry.exception',
      message: `save failed [code=23502] [details ${FILTERED}]`,
      data: { flow: 'submit', text: FILTERED },
    });
  });

  it('returns the same breadcrumb when it carries no content', () => {
    const crumb: Breadcrumb = { category: 'navigation', data: { from: '/a', to: '/b' } };
    const bare: Breadcrumb = { category: 'ui' };

    expect(scrubBreadcrumb(crumb)).toBe(crumb);
    expect(scrubBreadcrumb(bare)).toBe(bare);
  });
});

describe('scrubEvent', () => {
  it('scrubs message, exception values, extra, contexts, request data and breadcrumbs', () => {
    const event: Event = {
      message: `merge failed [code=P0001 details=${JOURNAL}]`,
      exception: {
        values: [
          { type: 'Error', value: `insert failed [code=23502 details=Failing row contains (${JOURNAL})]` },
          { type: 'Error' },
        ],
      },
      extra: { details: JOURNAL, hint: 'h', code: '23502' },
      contexts: {
        react: { componentStack: 'at Entry\n    at Journal' },
        submit: { transcript: JOURNAL, stage: 'admit' },
      },
      request: { url: 'https://example.test/webhook', data: { transcript: JOURNAL } },
      breadcrumbs: [{ category: 'submit', message: 'ok', data: { answer: JOURNAL } }],
    };

    expect(scrubEvent(event)).toEqual({
      message: `merge failed [code=P0001] [details ${FILTERED}]`,
      exception: {
        values: [
          { type: 'Error', value: `insert failed [code=23502] [details ${FILTERED}]` },
          { type: 'Error' },
        ],
      },
      extra: { details: FILTERED, hint: FILTERED, code: '23502' },
      contexts: {
        react: { componentStack: 'at Entry\n    at Journal' },
        submit: { transcript: FILTERED, stage: 'admit' },
      },
      request: { url: 'https://example.test/webhook', data: FILTERED },
      breadcrumbs: [{ category: 'submit', message: 'ok', data: { answer: FILTERED } }],
    });
  });

  it('does not truncate context strings, so component stacks survive whole', () => {
    const stack = 'at X\n'.repeat(200);
    const event: Event = { contexts: { react: { componentStack: stack } } };

    expect(scrubEvent(event)).toBe(event);
  });

  it('returns the same event when it carries no content', () => {
    const event: Event = {
      message: 'Fonts did not load in time',
      exception: { values: [{ type: 'Error', value: 'read ECONNRESET' }] },
      extra: { timeout_ms: 4000 },
      contexts: { os: { name: 'iOS' } },
      request: { url: 'https://example.test/' },
      breadcrumbs: [{ category: 'navigation' }],
    };

    expect(scrubEvent(event)).toBe(event);
    const bare: Event = {};
    expect(scrubEvent(bare)).toBe(bare);
  });

  it('scrubs tags and logentry, keeping a tag called name', () => {
    const event: Event = {
      tags: { flow: 'submit', note: JOURNAL, name: 'upload' },
      logentry: { message: `failed { detail: '${JOURNAL}' }`, params: [JOURNAL.repeat(10), { name: 'Sam' }] },
    };

    expect(scrubEvent(event)).toEqual({
      tags: { flow: 'submit', note: FILTERED, name: 'upload' },
      logentry: {
        message: `failed { detail: '${FILTERED}' }`,
        params: [`${JOURNAL.repeat(10).slice(0, MAX_DATA_STRING_CHARS)}…[truncated]`, { name: FILTERED }],
      },
    });
  });

  it('returns the same event when tags and logentry carry no content', () => {
    const event: Event = { tags: { flow: 'x' }, logentry: { message: 'ok' } };

    expect(scrubEvent(event)).toBe(event);
  });

  it('never mutates the event it was given', () => {
    const event: Event = { extra: { details: JOURNAL } };

    scrubEvent(event);

    expect(event.extra).toEqual({ details: JOURNAL });
  });
});

describe('every Simple Rituals and Firestore key, one at a time (SIM-237)', () => {
  const RITUAL = 'Call Mum';

  it.each([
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
    // No entry of their own: the `note`/`notes` suffixes catch them.
    'completionnote',
    'completionnotes',
  ])('filters %s', (key) => {
    expect(scrubData({ [key]: RITUAL })).toEqual({ [key]: FILTERED });
  });
});

describe('Firestore and Postgres text outside the known fields (SIM-237)', () => {
  const RITUAL = 'Call Mum';

  it.each([
    `Function setDoc() called with invalid data. Data must be an object, but it was: "${RITUAL}"`,
    `Function addDoc() called with invalid data. Unsupported field value: "${RITUAL}" (found in field title)`,
    `new row violates check constraint. Failing row contains (r-1, uid, ${RITUAL}, sub).`,
    `update rejected: title=${RITUAL}`,
    `update rejected: ritual_name="${RITUAL}", code=1`,
  ])('filters the value in %s', (text) => {
    expect(scrubText(text)).not.toContain(RITUAL);
  });

  it('keeps the text before the value', () => {
    expect(scrubText(`Data must be an object, but it was: "${RITUAL}"`)).toBe(
      `Data must be an object, but it was: ${FILTERED}`,
    );
    expect(scrubText(`Unsupported field value: "${RITUAL}" (found in field title)`)).toBe(
      `Unsupported field value: ${FILTERED} (found in field title)`,
    );
    expect(scrubText(`check failed. Failing row contains (r-1, ${RITUAL}).`)).toBe(
      `check failed. Failing row contains (${FILTERED})`,
    );
    expect(scrubText(`rejected: title=${RITUAL}\nnext`)).toBe(`rejected: title=${FILTERED}\nnext`);
  });

  it('leaves an assignment to any other key alone', () => {
    expect(scrubText('save failed code=23505 step=insert')).toBe('save failed code=23505 step=insert');
  });

  it('scans a long run of assignments in linear time', () => {
    const hostile = 'a_'.repeat(8000);
    const started = Date.now();
    scrubText(hostile, Infinity);
    scrubText(`${hostile}=x`, Infinity);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('the never-throwing wrappers', () => {
  const hostile = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('trap');
      },
    },
  );

  it('scrubs as usual when nothing throws', () => {
    const event: Event = { extra: { text: JOURNAL } };
    const crumb: Breadcrumb = { category: 'x', data: { text: JOURNAL } };

    expect(scrubEventSafely(event)).toEqual({ extra: { text: FILTERED } });
    expect(scrubBreadcrumbSafely(crumb)).toEqual({ category: 'x', data: { text: FILTERED } });
  });

  it('keeps debug_meta, so a fail-closed event still symbolicates', () => {
    const debugMeta = { images: [{ type: 'sourcemap' as const, code_file: 'app:///main.jsbundle', debug_id: 'd' }] };
    const event: Event = { event_id: 'e', debug_meta: debugMeta, extra: hostile };

    expect(scrubEventSafely(event)?.debug_meta).toEqual(debugMeta);
  });

  it('drops a breadcrumb it cannot scrub', () => {
    expect(scrubBreadcrumbSafely({ category: 'x', data: hostile })).toBeNull();
  });

  it('cuts an event it cannot scrub down to its identity and exception types', () => {
    const event: Event = {
      event_id: 'e',
      exception: { values: [{ type: 'Error', value: JOURNAL }, { type: 'X', value: JOURNAL, mechanism: { type: 'm' } }] },
      extra: hostile,
    };

    expect(scrubEventSafely(event)).toEqual({
      event_id: 'e',
      exception: {
        values: [
          { type: 'Error', value: FILTERED },
          { type: 'X', value: FILTERED, mechanism: { type: 'm' } },
        ],
      },
    });
  });
});

describe('Simple Rituals capture paths (SIM-237)', () => {
  const RITUAL = 'Call Mum before her chemo appointment';
  const UID = 'kQ3vT9xZpL0aB7cD8eF1gH2iJ4k2';

  it.each(['ritualId', 'timeKey', 'timeSegment', 'step', 'stage', 'provider', 'code', 'isPro', 'sourceUid', 'destinationUid', 'source', 'errorType'])(
    'leaves %s alone',
    (key) => {
      expect(isContentKey(key)).toBe(false);
    },
  );

  it('filters the auth uid the migration journal reports pass into extra', () => {
    // journalRefresh.ts reports { uid, source, ...context }; without this the Play Data safety
    // form would have to list User IDs as collected for Analytics.
    expect(isContentKey('uid')).toBe(true);
    expect(scrubData({ uid: UID, source: 'sync-ritual', ritualId: 'r-1', timeSegment: 'morning' })).toEqual({
      uid: FILTERED,
      source: 'sync-ritual',
      ritualId: 'r-1',
      timeSegment: 'morning',
    });
  });

  it('filters a ritual whole, and its name and subtitle wherever they sit', () => {
    const scrubbed = scrubData({
      ritualId: 'r-1',
      ritual: { id: 'r-1', n: RITUAL, sub: RITUAL, t: '7:00', tier: 'core', done: false },
      dto: { id: 'r-1', title: RITUAL, subtitle: RITUAL, displayTime: '7:00', position: 2 },
      row: { id: 'r-1', user_id: UID, title: RITUAL, subtitle: RITUAL, time_of_day: 'morning' },
      morning: [{ id: 'r-2', n: RITUAL, sub: RITUAL }],
      ritualName: RITUAL,
      completion_note: RITUAL,
    });

    expect(JSON.stringify(scrubbed)).not.toContain(RITUAL);
    expect(scrubbed).toEqual({
      ritualId: 'r-1',
      ritual: FILTERED,
      dto: { id: 'r-1', title: FILTERED, subtitle: FILTERED, displayTime: '7:00', position: 2 },
      row: { id: 'r-1', user_id: UID, title: FILTERED, subtitle: FILTERED, time_of_day: 'morning' },
      morning: [{ id: 'r-2', n: FILTERED, sub: FILTERED }],
      ritualName: FILTERED,
      completion_note: FILTERED,
    });
  });

  it('filters the document data a thrown Firestore value carries', () => {
    const thrown = Object.assign(new Error('Function setDoc() called with invalid data.'), {
      code: 'invalid-argument',
      customData: { email: 'someone@example.com', _tokenResponse: { idToken: 'secret' } },
      document: { title: RITUAL },
      fields: { title: { stringValue: RITUAL } },
    });

    const scrubbed = scrubData({ cause: thrown }) as { cause: Record<string, unknown> };

    expect(JSON.stringify(scrubbed)).not.toContain(RITUAL);
    expect(JSON.stringify(scrubbed)).not.toContain('someone@example.com');
    expect(scrubbed.cause).toEqual({
      code: 'invalid-argument',
      customData: FILTERED,
      document: FILTERED,
      fields: FILTERED,
      name: 'Error',
      message: 'Function setDoc() called with invalid data.',
    });
  });

  it.each([
    [
      `No document to update: projects/goodparts-prod/databases/(default)/documents/users/${UID}/rituals/r-1`,
      `No document to update: projects/goodparts-prod/databases/(default)/documents/${FILTERED}`,
    ],
    [
      `Function setDoc() called with invalid data. Unsupported field value: undefined (found in field title in document users/${UID}/rituals/r-1)`,
      `Function setDoc() called with invalid data. Unsupported field value: ${FILTERED} (found in field title in document users/${FILTERED})`,
    ],
    [
      `Invalid document reference. Document references must have an even number of segments, but users/${UID}/rituals has 3.`,
      `Invalid document reference. Document references must have an even number of segments, but users/${FILTERED} has 3.`,
    ],
    [
      `GET https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/users/${UID}?key=k`,
      `GET https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/${FILTERED}`,
    ],
  ])('strips the document path from %s', (input, expected) => {
    expect(scrubText(input)).toBe(expected);
  });

  it("filters the values a Firestore REST document quotes", () => {
    const text = `{"name":"projects/p/databases/(default)/documents/users/${UID}","fields":{"title":{"stringValue":"${RITUAL}"}}}`;

    const scrubbed = scrubText(text);

    expect(scrubbed).not.toContain(RITUAL);
    expect(scrubbed).not.toContain(UID);
  });

  it('keeps a Firestore error code and message that carry no path', () => {
    const text = 'FirebaseError: [code=permission-denied]: Missing or insufficient permissions.';

    expect(scrubText(text)).toBe(text);
  });

  it('filters the failing row of a ritual insert captured from PostgREST', () => {
    const event: Event = {
      extra: {
        message: 'Sync ritual failed',
        ritualId: 'r-1',
        cause: {
          code: '23502',
          message: 'null value in column "tier" of relation "rituals" violates not-null constraint',
          details: `Failing row contains (r-1, ${UID}, ${RITUAL}, , 7:00, null).`,
          hint: null,
        },
      },
    };

    const scrubbed = scrubEvent(event);

    expect(JSON.stringify(scrubbed)).not.toContain(RITUAL);
    expect((scrubbed.extra?.cause as Record<string, unknown> | undefined)?.details).toBe(FILTERED);
    expect(scrubbed.extra?.ritualId).toBe('r-1');
  });

  it('filters the ritual name a touch breadcrumb records as an accessibility label', () => {
    const crumb: Breadcrumb = {
      category: 'touch',
      message: 'Touch event within element: Row',
      data: { path: [{ name: 'Row', label: RITUAL }, { name: 'View', file: 'FeedScreen.tsx' }] },
    };

    expect(scrubBreadcrumb(crumb).data).toEqual({
      path: [{ name: FILTERED, label: FILTERED }, { name: FILTERED, file: 'FeedScreen.tsx' }],
    });
  });
});

describe('scrubEventSafely when nothing can be read', () => {
  it('filters the message of an event it has to cut down', () => {
    const event = {
      event_id: 'e',
      message: 'I wrote about my father',
      get extra(): Event['extra'] {
        throw new Error('unreadable');
      },
    } as Event;

    expect(scrubEventSafely(event)).toEqual({ event_id: 'e', message: FILTERED });
  });

  it('drops an event it can neither scrub nor cut down', () => {
    const unreadable = new Proxy({} as Event, {
      get() {
        throw new Error('unreadable');
      },
    });

    expect(scrubEventSafely(unreadable)).toBeNull();
  });
});

// The GoodParts app lives in its own repo now. Point GOODPARTS_DIR at a checkout of it, or keep
// one beside this repo as ../goodparts, to run the parity check; without one it is skipped.
const GOODPARTS_DIR = process.env.GOODPARTS_DIR ?? path.join(__dirname, '../../../goodparts');
const APP_POLICY = path.join(GOODPARTS_DIR, 'src/services/sentryScrubPolicy.ts');
const APP_SCRUBBER = path.join(GOODPARTS_DIR, 'src/services/sentryScrub.ts');
const HAS_GOODPARTS = existsSync(APP_POLICY) && existsSync(APP_SCRUBBER);
if (!HAS_GOODPARTS) {
  console.warn(`Skipping the GoodParts scrubber parity check: no GoodParts checkout at ${GOODPARTS_DIR}.`);
}

describe.skipIf(!HAS_GOODPARTS)('parity with the GoodParts scrubber (SIM-237)', () => {
  // No shared package between the repos, so Simple Rituals keeps its own copy of the GoodParts
  // scrubber. The denylists and the code must not drift: a key GoodParts filters, Simple Rituals
  // must too, and a fix to the patterns lands in all copies.
  const SR_POLICY = path.join(__dirname, 'sentryScrubPolicy.ts');
  const SR_SCRUBBER = path.join(__dirname, 'sentryScrub.ts');

  function listAfter(source: string, marker: string): string[] {
    const start = source.indexOf(marker);
    const block = source.slice(start, source.indexOf('\n]', start));
    return [...block.matchAll(/^\s*["']([a-z0-9]+)["'],$/gm)].map((match) => match[1] as string);
  }

  it('keeps the extracted policy identical', () => {
    expect(readFileSync(SR_POLICY, 'utf8')).toBe(
      readFileSync(APP_POLICY, 'utf8'),
    );
  });

  it.each(['const CONTENT_KEYS', 'const CONTENT_KEY_SUFFIXES'])('keeps %s identical', (marker) => {
    const app = listAfter(readFileSync(APP_POLICY, 'utf8'), marker);
    const ours = listAfter(readFileSync(SR_POLICY, 'utf8'), marker);

    expect(ours.length).toBeGreaterThan(0);
    expect(ours).toEqual(app);
  });

  it('keeps the code below the header identical, but for quote style', () => {
    const code = (path: string): string => {
      const source = readFileSync(path, 'utf8').replaceAll("'", '"');
      return source.slice(source.indexOf('export const FILTERED'));
    };

    expect(code(SR_SCRUBBER).length).toBeGreaterThan(1000);
    expect(code(SR_SCRUBBER)).toBe(code(APP_SCRUBBER));
  });
});

describe('email is content (GOO-877)', () => {
  it('filters an email wherever it sits', () => {
    expect(scrubData({ email: 'me@example.com', user: { Email: 'me@example.com' } })).toEqual({
      email: FILTERED,
      user: { Email: FILTERED },
    });
  });
});

describe('isSensitiveParam (GOO-877)', () => {
  it.each([
    'user_id',
    'userId',
    'uid',
    'token',
    'access_token',
    'refresh_token',
    'id_token',
    'apikey',
    'api_key',
    'x-api-key',
    'key',
    'signature',
    'X-Amz-Signature',
    'X-Amz-Credential',
    'sig',
    'code',
    'email',
    'phone',
    'password',
    'client_secret',
  ])('treats %s as sensitive', (name) => {
    expect(isSensitiveParam(name)).toBe(true);
  });

  it.each(['id', 'select', 'order', 'limit', 'page', 'type', 'status_code', 'keyword', 'code.function'])(
    'leaves %s alone',
    (name) => {
      expect(isSensitiveParam(name)).toBe(false);
    },
  );
});

describe('scrubUrl (GOO-877)', () => {
  const USER = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it('masks sensitive and content parameters and keeps the rest', () => {
    expect(scrubUrl('https://x.supabase.co/rest/v1/entries?select=id&user_id=eq.1&token=t&limit=5')).toBe(
      `https://x.supabase.co/rest/v1/entries?select=id&user_id=${FILTERED}&token=${FILTERED}&limit=5`,
    );
    expect(scrubUrl('/search?text=hello&name=Ann&page=2')).toBe(`/search?text=${FILTERED}&name=${FILTERED}&page=2`);
  });

  it('masks the tokens an auth redirect carries in its fragment', () => {
    expect(scrubUrl('goodparts://auth#access_token=a&refresh_token=b&type=recovery')).toBe(
      `goodparts://auth#access_token=${FILTERED}&refresh_token=${FILTERED}&type=recovery`,
    );
  });

  it('decodes a percent-encoded parameter name, and keeps one that does not decode', () => {
    expect(scrubUrl('/a?user%5Fid=1&access%5Ftoken=2')).toBe(`/a?user%5Fid=${FILTERED}&access%5Ftoken=${FILTERED}`);
    expect(scrubUrl('/a?%E0%A4%A=1')).toBe('/a?%E0%A4%A=1');
  });

  it('keeps a parameter without a value and an empty query', () => {
    expect(scrubUrl('/a?flag&token=x&')).toBe(`/a?flag&token=${FILTERED}&`);
    expect(scrubUrl('/a?')).toBe('/a?');
  });

  it('masks UUIDs, which in these apps are row ids or the auth uid a storage path starts with', () => {
    expect(scrubUrl(`https://x.supabase.co/storage/v1/object/sign/audio/${USER}/take.m4a?token=t`)).toBe(
      `https://x.supabase.co/storage/v1/object/sign/audio/${FILTERED}/take.m4a?token=${FILTERED}`,
    );
    expect(scrubUrl(`/rest/v1/entries?id=eq.${USER.toUpperCase()}`)).toBe(`/rest/v1/entries?id=eq.${FILTERED}`);
  });

  it('masks credentials in the authority but not an @ in the path', () => {
    expect(scrubUrl('https://me:pw@example.com/p?q=1')).toBe(`https://${FILTERED}@example.com/p?q=1`);
    expect(scrubUrl('https://me@example.com')).toBe(`https://${FILTERED}@example.com`);
    expect(scrubUrl('https://example.com/a@b')).toBe('https://example.com/a@b');
  });

  it('returns a URL with nothing to mask as it is', () => {
    const url = 'https://example.com/v1/entries/abc?select=id#top';

    expect(scrubUrl(url)).toBe(url);
  });

  it('scans no further than MAX_SCAN_CHARS, marking the cut', () => {
    const long = `/a?${'b'.repeat(MAX_SCAN_CHARS)}&token=x`;

    expect(scrubUrl(long)).toBe(`/a?${'b'.repeat(MAX_SCAN_CHARS - 3)}…[truncated]`);
  });

  it.each([
    ['separators', `?${'&='.repeat(200_000)}`],
    ['percent signs', `?${'%'.repeat(400_000)}=1`],
    ['near-UUIDs', `/${'0123abcd-'.repeat(50_000)}`],
    ['at signs', `https://${'@'.repeat(400_000)}`],
    ['hashes and queries', '?#'.repeat(200_000)],
  ])('stays fast on a hostile run of %s', (_label, hostile) => {
    // Warm up first, and allow for a loaded CI runner: a quadratic scan of 400K characters takes
    // minutes, so the budget still catches one.
    scrubUrl(hostile.slice(0, 64));
    const started = Date.now();

    scrubUrl(hostile);
    scrubQueryString(hostile);

    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('scrubQueryString (GOO-877)', () => {
  it('masks a query with or without its leading ?', () => {
    expect(scrubQueryString('user_id=1&page=2')).toBe(`user_id=${FILTERED}&page=2`);
    expect(scrubQueryString('?uid=1&page=2')).toBe(`?uid=${FILTERED}&page=2`);
  });

  it('scans no further than MAX_SCAN_CHARS, marking the cut', () => {
    expect(scrubQueryString(`a=${'b'.repeat(MAX_SCAN_CHARS)}`)).toBe(`a=${'b'.repeat(MAX_SCAN_CHARS - 2)}…[truncated]`);
  });
});

describe('spans and the transaction request (GOO-877)', () => {
  const USER = '0f8fad5b-d9cb-469f-a165-70867728950e';
  // Span attributes are typed as primitives, but a capture site can set anything; build them loosely.
  const span = (data: object, description?: string): NonNullable<Event['spans']>[number] => ({
    span_id: 's',
    trace_id: 't',
    start_timestamp: 1,
    description,
    data: data as NonNullable<Event['spans']>[number]['data'],
  });

  it('sanitizes every URL-bearing attribute a fetch or http span carries', () => {
    const event: Event = {
      type: 'transaction',
      spans: [
        span(
          {
            url: `https://h.co/rest/v1/entries?user_id=eq.${USER}&select=id`,
            'http.url': 'https://h.co/a?token=t',
            'http.query': '?access_token=a&page=1',
            'url.full': 'https://h.co/a?apikey=k',
            'url.query': 'signature=s&x=1',
            'http.target': '/a?sig=s',
            'http.fragment': '#refresh_token=r',
            'http.method': 'GET',
            'server.address': 'h.co',
            'sentry.op': 'http.client',
            type: 'fetch',
          },
          `GET https://h.co/rest/v1/entries?user_id=eq.${USER}&select=id`,
        ),
      ],
    };

    const [scrubbed] = scrubEvent(event).spans ?? [];

    expect(scrubbed?.data).toEqual({
      url: `https://h.co/rest/v1/entries?user_id=${FILTERED}&select=id`,
      'http.url': `https://h.co/a?token=${FILTERED}`,
      'http.query': `?access_token=${FILTERED}&page=1`,
      'url.full': `https://h.co/a?apikey=${FILTERED}`,
      'url.query': `signature=${FILTERED}&x=1`,
      'http.target': `/a?sig=${FILTERED}`,
      'http.fragment': `#refresh_token=${FILTERED}`,
      'http.method': 'GET',
      'server.address': 'h.co',
      'sentry.op': 'http.client',
      type: 'fetch',
    });
    expect(scrubbed?.description).toBe(`GET https://h.co/rest/v1/entries?user_id=${FILTERED}&select=id`);
  });

  it('applies the content-key denylist and the sensitive keys to span data at any depth', () => {
    const event: Event = {
      spans: [
        span({
          user_id: USER,
          'app.payload': { nested: { email: 'me@example.com', transcript: JOURNAL, token: 't', count: 2 } },
          label: JOURNAL,
          'ui.component_name': 'RecordButton',
          'frames.total': 3,
          'http.response.status_code': 200,
          url: 42,
          'http.url': null,
        }),
      ],
    };

    expect(scrubEvent(event).spans?.[0]?.data).toEqual({
      user_id: FILTERED,
      'app.payload': { nested: { email: FILTERED, transcript: FILTERED, token: FILTERED, count: 2 } },
      label: FILTERED,
      'ui.component_name': 'RecordButton',
      'frames.total': 3,
      'http.response.status_code': 200,
      url: 42,
      'http.url': null,
    });
  });

  it('scrubs a span description that quotes content or embeds URLs', () => {
    const event: Event = {
      spans: [
        span({}, `navigate goodparts://auth#access_token=a to /entry/${USER}`),
        span({}, `save failed [code=23502 details=${JOURNAL}]`),
      ],
    };

    const spans = scrubEvent(event).spans;

    expect(spans?.[0]?.description).toBe(`navigate goodparts://auth#access_token=${FILTERED} to /entry/${FILTERED}`);
    expect(spans?.[1]?.description).toBe(`save failed [code=23502] [details ${FILTERED}]`);
  });

  it('caps a span description, cutting a huge one before it is scanned', () => {
    const event: Event = { spans: [span({}, 'x'.repeat(MAX_SCAN_CHARS * 4))] };

    expect(scrubEvent(event).spans?.[0]?.description).toBe(`${'x'.repeat(MAX_MESSAGE_CHARS)}…[truncated]`);
  });

  it('caps a long span attribute at MAX_MESSAGE_CHARS', () => {
    const event: Event = { spans: [span({ 'db.statement': 'q'.repeat(MAX_MESSAGE_CHARS + 1), url: `/${'p'.repeat(MAX_MESSAGE_CHARS)}` })] };

    expect(scrubEvent(event).spans?.[0]?.data).toEqual({
      'db.statement': `${'q'.repeat(MAX_MESSAGE_CHARS)}…[truncated]`,
      url: `/${'p'.repeat(MAX_MESSAGE_CHARS - 1)}…[truncated]`,
    });
  });

  it('sanitizes the root span data in the trace context', () => {
    const event: Event = {
      contexts: {
        trace: { trace_id: 't', span_id: 's', data: { 'http.url': '/a?token=t', name: 'x', 'sentry.op': 'navigation' } },
        os: { name: 'iOS' },
      },
    };

    expect(scrubEvent(event).contexts).toEqual({
      trace: { trace_id: 't', span_id: 's', data: { 'http.url': `/a?token=${FILTERED}`, name: FILTERED, 'sentry.op': 'navigation' } },
      os: { name: 'iOS' },
    });
  });

  it('sanitizes the transaction request URL and query string', () => {
    const asString: Event = { request: { url: `https://h.co/u/${USER}?email=a@b.co&page=1`, query_string: 'token=t&page=1' } };
    const asObject: Event = { request: { method: 'GET', query_string: { code: 'c', page: '1' } } };

    expect(scrubEvent(asString).request).toEqual({
      url: `https://h.co/u/${FILTERED}?email=${FILTERED}&page=1`,
      query_string: `token=${FILTERED}&page=1`,
    });
    expect(scrubEvent(asObject).request).toEqual({ method: 'GET', query_string: { code: FILTERED, page: '1' } });
  });

  it('returns the event itself when no span, trace or request needed scrubbing', () => {
    const event: Event = {
      type: 'transaction',
      spans: [span({ 'http.method': 'GET', url: 'https://h.co/a?select=id' }, 'GET https://h.co/a'), { span_id: 's', trace_id: 't', start_timestamp: 1 } as never],
      contexts: { trace: { trace_id: 't', span_id: 's', data: { 'sentry.op': 'navigation' } }, app: { app_name: 'GP' } },
      request: { method: 'GET', url: 'https://h.co/a?page=1', query_string: { page: '1' } },
    };

    expect(scrubEvent(event)).toBe(event);
  });

  it('never mutates the spans it was given', () => {
    const data = { 'http.url': '/a?token=t' };
    const event: Event = { spans: [span(data)] };

    scrubEvent(event);

    expect(data).toEqual({ 'http.url': '/a?token=t' });
  });

  it('drops a transaction whose span data cannot be scrubbed', () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('trap');
        },
      },
    );
    const event: Event = { event_id: 'e', type: 'transaction', spans: [span(hostile)] };

    expect(scrubEventSafely(event)).toBeNull();
  });
});

describe('review follow-ups (GOO-877)', () => {
  const USER = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const span = (data: object, description?: string): NonNullable<Event['spans']>[number] => ({
    span_id: 's',
    trace_id: 't',
    start_timestamp: 1,
    description,
    data: data as NonNullable<Event['spans']>[number]['data'],
  });
  const HYPHEN_RUN = 'a-'.repeat(MAX_SCAN_CHARS / 2);

  it('scans a run of hyphen-joined words in linear time', () => {
    scrubText(HYPHEN_RUN.slice(0, 64), Infinity);
    const started = Date.now();

    scrubText(HYPHEN_RUN, Infinity);
    scrubText(`${HYPHEN_RUN}: "x"`, Infinity);

    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('still finds a quoted content field after a hyphenated word', () => {
    expect(scrubText(`x-y {"transcript":"${JOURNAL}"}`)).toBe(`x-y {"transcript": '${FILTERED}'}`);
    expect(scrubText(`{"x-transcript":"${JOURNAL}"}`)).toBe(`{"x-transcript": '${FILTERED}'}`);
  });

  it('scrubs a transaction of many hostile spans within a fixed budget', () => {
    const spans = Array.from({ length: 300 }, () =>
      span({ 'db.statement': HYPHEN_RUN, nested: [HYPHEN_RUN] }, `GET /${HYPHEN_RUN}`),
    );
    const event: Event = { type: 'transaction', spans, extra: { note_id: HYPHEN_RUN } };
    scrubEvent({ type: 'transaction', spans: spans.slice(0, 1) });
    const started = Date.now();

    scrubEvent(event);

    expect(Date.now() - started).toBeLessThan(5000);
  });

  it.each(['userEmail', 'user_email', 'emailAddress', 'contact_email_address'])('treats %s as content', (key) => {
    expect(isContentKey(key)).toBe(true);
    expect(scrubData({ [key]: 'me@example.com' })).toEqual({ [key]: FILTERED });
  });

  it('filters an email address in free text, a URL path and a PostgREST filter', () => {
    expect(scrubText('Email address "me.too+x@example.co.uk" is invalid')).toBe(`Email address "${FILTERED}" is invalid`);
    expect(scrubUrl('https://h.co/users-by-email/me@example.com/x')).toBe(`https://h.co/users-by-email/${FILTERED}/x`);
    expect(scrubQueryString(`or=(email.eq.me@example.com,user_id.eq.${USER})`)).toBe(
      `or=(${FILTERED},user_id.eq.${FILTERED})`,
    );
  });

  it('keeps an @ that is not an address', () => {
    expect(scrubText('expo-router@4.0.1 and @scope/pkg and a@b and x@')).toBe('expo-router@4.0.1 and @scope/pkg and a@b and x@');
  });

  it('filters adjacent and repeated addresses, each once', () => {
    expect(scrubText('a@b.co,c@d.org a@b.co.')).toBe(`${FILTERED},${FILTERED} ${FILTERED}.`);
  });

  it('stays fast on a hostile run of at signs and address characters', () => {
    const started = Date.now();

    scrubText('a@'.repeat(MAX_SCAN_CHARS / 2), Infinity);
    scrubText(`a@${'b.'.repeat(MAX_SCAN_CHARS / 2)}`, Infinity);
    scrubText(`${'a'.repeat(MAX_SCAN_CHARS - 10)}@x.co`, Infinity);

    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('sanitizes a URL in span data under any key, in an array or nested', () => {
    const event: Event = {
      spans: [
        span({
          redirect: 'https://x.co/cb?code=abc&state=s',
          'http.request.header.referer': 'https://x.co/?token=t',
          nested: { deep: { list: ['https://h.co/?token=q'] } },
          'http.url': ['https://h.co/?token=q'],
          route: '/entry?entry_id=1#access_token=a',
        }),
      ],
    };

    expect(scrubEvent(event).spans?.[0]?.data).toEqual({
      redirect: `https://x.co/cb?code=${FILTERED}&state=s`,
      'http.request.header.referer': `https://x.co/?token=${FILTERED}`,
      nested: { deep: { list: [`https://h.co/?token=${FILTERED}`] } },
      'http.url': [`https://h.co/?token=${FILTERED}`],
      route: `/entry?entry_id=1#access_token=${FILTERED}`,
    });
  });

  it('sanitizes the URL and query of a fetch, xhr or http breadcrumb', () => {
    const fetch: Breadcrumb = {
      category: 'fetch',
      data: { url: `https://x.co/rest/v1/e?user_id=eq.${USER}&access_token=SECRET`, method: 'GET', status_code: 200 },
    };
    const http: Breadcrumb = {
      type: 'http',
      category: 'http',
      data: {
        url: 'https://x.co/rest/v1/e',
        'http.method': 'GET',
        'http.query': `user_id=eq.${USER}&email=eq.me@example.com&select=id`,
        'http.fragment': 'access_token=a',
      },
    };

    expect(scrubBreadcrumb(fetch).data).toEqual({
      url: `https://x.co/rest/v1/e?user_id=${FILTERED}&access_token=${FILTERED}`,
      method: 'GET',
      status_code: 200,
    });
    expect(scrubBreadcrumb(http).data).toEqual({
      url: 'https://x.co/rest/v1/e',
      'http.method': 'GET',
      'http.query': `user_id=${FILTERED}&email=${FILTERED}&select=id`,
      'http.fragment': `access_token=${FILTERED}`,
    });
  });

  it('keeps an error code in breadcrumb data', () => {
    const crumb: Breadcrumb = { category: 'sentry.exception', data: { code: 'PGRST116', key: 'k' } };

    expect(scrubBreadcrumb(crumb)).toBe(crumb);
  });

  it('masks a query string given as pairs and the request headers', () => {
    const event: Event = {
      request: {
        query_string: [
          ['token', 'abc'],
          ['email', 'me@example.com'],
          ['id', `eq.${USER}`],
          ['page', '1'],
        ],
        headers: {
          Authorization: 'Bearer secret',
          Cookie: 'sb=1',
          Referer: 'https://x.co/?token=t&page=1',
          'User-Agent': 'node',
        },
      },
    };

    expect(scrubEvent(event).request).toEqual({
      query_string: [
        ['token', FILTERED],
        ['email', FILTERED],
        ['id', `eq.${FILTERED}`],
        ['page', '1'],
      ],
      headers: {
        Authorization: FILTERED,
        Cookie: FILTERED,
        Referer: `https://x.co/?token=${FILTERED}&page=1`,
        'User-Agent': 'node',
      },
    });
  });

  it('returns a request whose pairs and headers needed nothing as it is', () => {
    const request = { query_string: [['page', '1']] as [string, string][], headers: { Accept: 'json' } };
    const event: Event = { request };

    expect(scrubEvent(event).request).toBe(request);
  });

  it('masks a sensitive assignment in a span description outside any query', () => {
    const event: Event = {
      spans: [
        span({}, 'auth callback code=abc token=xyz state=s'),
        span({}, 'save failed [code=23502] code=PGRST116 token= user_id=1&x'),
      ],
    };

    const spans = scrubEvent(event).spans;

    expect(spans?.[0]?.description).toBe(`auth callback code=${FILTERED} token=${FILTERED} state=s`);
    expect(spans?.[1]?.description).toBe(`save failed [code=23502] code=PGRST116 token= user_id=${FILTERED}&x`);
  });

  it('masks a Firestore document path in a span URL, as in its description', () => {
    const url = 'https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/users/abcUID123/rituals/r1?key=k';
    const event: Event = { spans: [span({ 'http.url': url }, `GET ${url}`)] };

    const [scrubbed] = scrubEvent(event).spans ?? [];

    const expected = `https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/${FILTERED}?key=${FILTERED}`;
    expect(scrubbed?.data).toEqual({ 'http.url': expected });
    expect(scrubbed?.description).toBe(`GET ${expected}`);
  });

  it('gives the trace context data only the span treatment', () => {
    const event: Event = {
      contexts: {
        trace: { trace_id: 't', span_id: 's', data: { 'http.url': '/a?title=foo&limit=10&token=x' } },
        app: { note: JOURNAL },
      },
    };

    expect(scrubEvent(event).contexts).toEqual({
      trace: { trace_id: 't', span_id: 's', data: { 'http.url': `/a?title=${FILTERED}&limit=10&token=${FILTERED}` } },
      app: { note: FILTERED },
    });
  });

  it('masks a UUID in a standalone query attribute', () => {
    const event: Event = { spans: [span({ 'http.query': `?id=eq.${USER}`, 'url.query': `entry=${USER}` })] };

    expect(scrubEvent(event).spans?.[0]?.data).toEqual({
      'http.query': `?id=eq.${FILTERED}`,
      'url.query': `entry=${FILTERED}`,
    });
  });

  it.each(['provider_token', 'sessionToken', 'X-Goog-Token', 'http.request.header.authorization', 'set-cookie'])(
    'treats the prefixed credential %s as sensitive',
    (name) => {
      expect(isSensitiveParam(name)).toBe(true);
      expect(scrubUrl(`/a?${name}=v&page=1`)).toBe(`/a?${name}=${FILTERED}&page=1`);
    },
  );

  it('masks the parameters of a hash route', () => {
    expect(scrubUrl('https://a.b/#/cb?code=abc&state=s')).toBe(`https://a.b/#/cb?code=${FILTERED}&state=s`);
    expect(scrubUrl('https://a.b/#/cb')).toBe('https://a.b/#/cb');
  });

  it('filters the conversation in gen_ai span attributes and keeps the model and token counts', () => {
    const event: Event = {
      spans: [
        span({
          'gen_ai.request.messages': `[{"role":"user","content":"${JOURNAL}"}]`,
          'gen_ai.input.messages': JOURNAL,
          'gen_ai.output.messages': JOURNAL,
          'gen_ai.response.text': JOURNAL,
          'gen_ai.system_instructions': JOURNAL,
          'gen_ai.request.model': 'claude',
          'gen_ai.system': 'anthropic',
          'gen_ai.operation.name': 'chat',
          'gen_ai.response.id': 'r1',
          'gen_ai.usage.input_tokens': 12,
        }),
      ],
    };

    expect(scrubEvent(event).spans?.[0]?.data).toEqual({
      'gen_ai.request.messages': FILTERED,
      'gen_ai.input.messages': FILTERED,
      'gen_ai.output.messages': FILTERED,
      'gen_ai.response.text': FILTERED,
      'gen_ai.system_instructions': FILTERED,
      'gen_ai.request.model': 'claude',
      'gen_ai.system': 'anthropic',
      'gen_ai.operation.name': 'chat',
      'gen_ai.response.id': 'r1',
      'gen_ai.usage.input_tokens': 12,
    });
  });

  it('drops a transaction that cannot be scrubbed, and still fails an error event closed', () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('trap');
        },
      },
    );

    expect(scrubEventSafely({ event_id: 'e', type: 'transaction', spans: [span(hostile)] })).toBeNull();
    expect(scrubEventSafely({ event_id: 'e', extra: hostile as Record<string, unknown> })).toEqual({ event_id: 'e' });
  });
  it('masks an assignment that runs to the end of a span description', () => {
    expect(scrubEvent({ spans: [span({}, 'callback token=xyz')] }).spans?.[0]?.description).toBe(
      `callback token=${FILTERED}`,
    );
  });

  it('leaves odd query-string pairs as they are', () => {
    const pairs = [['token', null], ['page', 1], ['solo'], [1, 'x'], 'flag', ['email', 'a@b.co']];
    const event = { request: { query_string: pairs } } as unknown as Event;

    expect(scrubEvent(event).request?.query_string).toEqual([
      ['token', null],
      ['page', 1],
      ['solo'],
      [1, 'x'],
      'flag',
      ['email', FILTERED],
    ]);
  });
  it('keeps the parameters after a masked content parameter in a span description', () => {
    const event: Event = { spans: [span({}, 'GET https://h.co/a?email=me@example.com&page=2&title=x&limit=5')] };

    expect(scrubEvent(event).spans?.[0]?.description).toBe(
      `GET https://h.co/a?email=${FILTERED}&page=2&title=${FILTERED}&limit=5`,
    );
    expect(scrubText(`title=${FILTERED} ${JOURNAL}`)).toBe(`title=${FILTERED}`);
  });
});
