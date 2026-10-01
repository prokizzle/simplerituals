/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Breadcrumb, Event } from '@sentry/core';
import {
  FILTERED,
  MAX_DATA_STRING_CHARS,
  MAX_MESSAGE_CHARS,
  MAX_SCAN_CHARS,
  isContentKey,
  scrubBreadcrumb,
  scrubBreadcrumbSafely,
  scrubData,
  scrubEvent,
  scrubEventSafely,
  scrubText,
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

  it.each(['ritualId', 'timeKey', 'timeSegment', 'step', 'stage', 'provider', 'code', 'isPro', 'uid', 'source', 'errorType'])(
    'leaves %s alone',
    (key) => {
      expect(isContentKey(key)).toBe(false);
    },
  );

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
    expect((scrubbed.extra?.cause as Record<string, unknown>).details).toBe(FILTERED);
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

describe('parity with the GoodParts scrubber (SIM-237)', () => {
  // No shared package in this monorepo, so Simple Rituals keeps its own copy of the GoodParts
  // scrubber. The denylists and the code must not drift: a key GoodParts filters, Simple Rituals
  // must too, and a fix to the patterns lands in all copies.
  const APP_SCRUBBER = path.join(__dirname, '../../../goodparts/src/services/sentryScrub.ts');
  const SR_SCRUBBER = path.join(__dirname, 'sentryScrub.ts');

  function listAfter(source: string, marker: string): string[] {
    const start = source.indexOf(marker);
    const block = source.slice(start, source.indexOf('\n]', start));
    return [...block.matchAll(/^\s*["']([a-z0-9]+)["'],$/gm)].map((match) => match[1] as string);
  }

  it.each(['const CONTENT_KEYS', 'const CONTENT_KEY_SUFFIXES'])('keeps %s identical', (marker) => {
    const app = listAfter(readFileSync(APP_SCRUBBER, 'utf8'), marker);
    const ours = listAfter(readFileSync(SR_SCRUBBER, 'utf8'), marker);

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
