import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeEntries, assertBundleCoverage, assertNoOptionalOnly } from './mobile-notices.mjs';

test('native entries preserve full grant, Apache NOTICE and separately attributed vendored code', () => {
  const data = { texts: { a: 'Copyright Alice\nMIT grant', b: 'Copyright Bob\nBSD grant' }, packages: [
    { name: '@a/b', version: '1', license: 'MIT', text: 'a', notice: 'Apache NOTICE', vendored: [{ path: 'vendor/LICENSE', text: 'b' }] },
  ] };
  const [entry] = nativeEntries(data);
  assert.equal(entry.name, '@a/b');
  assert.equal(entry.version, '1');
  assert.equal(entry.body, 'Copyright Alice\nMIT grant\n\nNOTICE\nApache NOTICE\n\nvendor/LICENSE\nCopyright Bob\nBSD grant');
  assert.throws(() => nativeEntries({ ...data, texts: {} }), /Missing license text/);
  assert.throws(() => nativeEntries({ ...data, packages: [{ ...data.packages[0], text: null }] }), /Missing license text/);
});

test('release source maps catch an omitted or wrongly excluded mobile dependency', () => {
  const entries = [{ name: '@a/b' }];
  assertBundleCoverage(['../node_modules/@a/b/index.js', 'src/app.ts'], entries, new Set());
  assertBundleCoverage(['../node_modules/local/index.js'], [], new Set(['local']));
  assert.throws(() => assertBundleCoverage(['node_modules/omitted/index.js'], entries, new Set()), /omitted/);
  assert.throws(() => assertBundleCoverage(['C:\\app\\node_modules\\web-only\\index.js'], entries, new Set()), /web-only/);
});

// This runs before installs in CI: source captures must remain self-contained.
test('supplemental captures have readable text and font attribution', async () => {
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync(new URL('./mobile-license-sources.json', import.meta.url)));
  for (const capture of Object.values(data.packages)) {
    assert.ok(data.texts[capture.text]?.length > 100, capture.url);
    assert.ok(capture.url.startsWith('https://'));
  }
  for (const font of Object.values(data.fonts)) {
    assert.match(font.text, /SIL OPEN FONT LICENSE/);
    assert.match(font.text, /Copyright/);
    assert.ok(Object.keys(font.files).length);
  }
  for (const license of Object.values(data.androidLicenses)) assert.ok(license.content.length > 100, license.name);
});

test('an optional-only lock entry fails until notBundled lists it (the EAS runtime split, GOO-466)', () => {
  const entry = (name, flags = {}) => ({ name, version: '1.0.0', path: `node_modules/${name}`, dev: false, optional: false, os: null, cpu: null, ...flags });
  const packages = [
    entry('ships'),
    entry('@pkgjs/parseargs', { optional: true }),
    entry('dev-tool', { dev: true, optional: true }),
    entry('fsevents', { optional: true, os: ['darwin'] }),
    entry('nested', { optional: true, path: '../becomingone/node_modules/nested' }),
  ];
  assert.throws(() => assertNoOptionalOnly(packages, new Set(), 'fixture'), (error) => {
    assert.match(error.message, /@pkgjs\/parseargs@1\.0\.0/);
    assert.doesNotMatch(error.message, /(dev-tool|fsevents|nested|ships)@/);
    return true;
  });
  assertNoOptionalOnly(packages, new Set(['@pkgjs/parseargs@1.0.0']), 'fixture');
});

// Runs before installs in CI: only the tracked lockfiles and the committed sources are read.
test('every mobile app lockfile is free of unlisted optional-only entries', async () => {
  const { readFileSync } = await import('node:fs');
  const { inventory } = await import('./check-licenses.mjs');
  const { notBundled } = JSON.parse(readFileSync(new URL('./mobile-license-sources.json', import.meta.url)));
  for (const app of ['goodparts', 'becomingone', 'shanks-awareness']) {
    const label = `apps/${app}/package-lock.json`;
    const text = readFileSync(new URL(`../${label}`, import.meta.url), 'utf8');
    const [surface] = inventory([{ label, text }]).lockfiles;
    assertNoOptionalOnly(surface.packages, new Set(Object.keys(notBundled)), label);
  }
});
