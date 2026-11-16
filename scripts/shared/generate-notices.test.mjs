import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LICENSE_FILE_PATTERN,
  buildNotices,
  findLicenseText,
  findVendoredLicences,
  isHostBinary,
  shipsToUsers,
  staleLicenceKeys,
  staleNoticeKeys,
} from './generate-notices.mjs';

/**
 * A throwaway app root containing a node_modules tree. Each entry is
 * [lockfilePath, {filename: contents}] where lockfilePath is the lockfile KEY, e.g.
 * `node_modules/a` or `node_modules/expo/node_modules/@expo/cli`.
 */
function modulesFixture(entries) {
  const root = mkdtempSync(path.join(tmpdir(), 'notices-'));
  for (const [lockfilePath, files] of entries) {
    const dir = path.join(root, lockfilePath);
    mkdirSync(dir, { recursive: true });
    for (const [file, contents] of Object.entries(files)) {
      // A filename may be a nested path (`vendor/bspatch/LICENSE`), for vendored-code fixtures.
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), contents, 'utf8');
    }
  }
  return root;
}

const pkg = (name, over = {}) => ({
  name,
  path: `node_modules/${name}`,
  version: '1.0.0',
  license: 'MIT',
  dev: false,
  optional: false,
  devOptional: false,
  os: null,
  cpu: null,
  ...over,
});

describe('LICENSE_FILE_PATTERN', () => {
  it('is pinned, because every coverage number quoted about this repo is an artifact of the matcher', () => {
    for (const name of ['LICENSE', 'LICENCE', 'license', 'LICENSE.md', 'LICENSE.txt', 'COPYING']) {
      assert.ok(LICENSE_FILE_PATTERN.test(name), `${name} should match`);
    }
    for (const name of ['package.json', 'index.js', 'licenses.js', 'license-check.js']) {
      assert.equal(LICENSE_FILE_PATTERN.test(name), false, `${name} should not match`);
    }
  });

  it('accepts a SUFFIXED name, which is how 13 packages in this tree ship their licence', () => {
    // The old pattern allowed an extension but not a suffix, so LICENSE-MIT.txt did not match and
    // css.escape, emoji-regex, jsesc, ignore, the four unicode-*-ecmascript packages and others
    // were all recorded as shipping no licence text while the MIT text sat in the tarball.
    for (const name of ['LICENSE-MIT', 'LICENSE-MIT.txt', 'LICENSE_FONT', 'LICENSE.APACHE2']) {
      assert.ok(LICENSE_FILE_PATTERN.test(name), `${name} should match`);
    }
  });

  it('does not swallow source files, which widening for suffixes otherwise would', () => {
    // license-check.js matched once the pattern accepted a suffix, and its build script would
    // then have been published as this package's licence. Verified against the tree: no real
    // licence file carries a code extension, so the exclusion costs nothing.
    for (const name of ['license-check.js', 'licenses.ts', 'LICENSE.json', 'copying.py', 'license.yml']) {
      assert.equal(LICENSE_FILE_PATTERN.test(name), false, `${name} should not match`);
    }
  });

  it('no longer claims NOTICE files, which are sourced from the upstream sweep instead', () => {
    // Apache-2.0 4(d) attaches to the UPSTREAM NOTICE, and npm tarballs routinely omit one the
    // repository publishes — so a tarball NOTICE is not the authority (GOO-642 settles that per
    // upstream). Matching it here would also duplicate xcode's notice into its licence text.
    // Verified against the tree: zero packages rely on a NOTICE for their licence text.
    assert.equal(LICENSE_FILE_PATTERN.test('NOTICE'), false);
    assert.equal(LICENSE_FILE_PATTERN.test('NOTICE.txt'), false);
  });
});

describe('shipsToUsers', () => {
  it('excludes packages strictly inside the devDependencies tree', () => {
    assert.equal(shipsToUsers(pkg('jest', { dev: true })), false);
  });

  it('includes optional and devOptional packages, because a production install can pull them in', () => {
    assert.equal(shipsToUsers(pkg('fsevents', { optional: true })), true);
    assert.equal(shipsToUsers(pkg('babel-preset-current-node-syntax', { devOptional: true })), true);
    assert.equal(shipsToUsers(pkg('react')), true);
  });
});

describe('isHostBinary', () => {
  it('flags packages npm restricts to a host platform or architecture', () => {
    assert.equal(isHostBinary(pkg('fsevents', { os: ['darwin'], optional: true })), true);
    assert.equal(isHostBinary(pkg('lightningcss-darwin-arm64', { os: ['darwin'], cpu: ['arm64'] })), true);
    assert.equal(isHostBinary(pkg('react')), false);
  });

  it('excludes them from the shipped set, because only one variant installs per machine', () => {
    // This is the bug CI caught: generated on darwin the file carried license text for
    // lightningcss-darwin-arm64; the same command on the linux runner did not, so the staleness
    // gate failed against a file that was correct for whoever ran it last.
    assert.equal(shipsToUsers(pkg('fsevents', { os: ['darwin'], optional: true })), false);
    assert.equal(shipsToUsers(pkg('react')), true);
  });

  it('still excludes them when the constraint names android, which npm os CAN do', () => {
    // lightningcss-android-arm64 and @sentry/cli-linux-arm64 both list android. So "npm os never
    // names an app target" is the wrong reason to exclude these; they are build-host tooling.
    assert.equal(shipsToUsers(pkg('lightningcss-android-arm64', { os: ['android'], cpu: ['arm64'] })), false);
  });
});

describe('findLicenseText', () => {
  it('reads the license file from the package root', () => {
    const root = modulesFixture([['node_modules/a', { LICENSE: 'MIT text for a\n' }]]);
    assert.equal(findLicenseText(root, 'node_modules/a'), 'MIT text for a');
  });

  it('captures EVERY distinct licence a package ships, not just the first', () => {
    // @bcoe/v8-coverage ships LICENSE.md (MIT, Charles Samborski) and LICENSE.txt (ISC-style,
    // "Contributors") — two different grants from different holders. Picking one dropped the
    // other's attribution entirely. @expo-google-fonts/material-symbols is the same shape:
    // LICENSE is the MIT wrapper, LICENSE_FONT is the Apache-2.0 font.
    const root = modulesFixture([['node_modules/a', { 'LICENSE.md': 'mit text', 'LICENSE.txt': 'isc text' }]]);
    const text = findLicenseText(root, 'node_modules/a');
    assert.ok(text.includes('mit text'), 'first licence missing');
    assert.ok(text.includes('isc text'), 'second licence missing');
  });

  it('does not repeat the same licence shipped under two names', () => {
    const root = modulesFixture([['node_modules/a', { LICENSE: 'same body', 'LICENSE.md': 'same body' }]]);
    assert.equal(findLicenseText(root, 'node_modules/a'), 'same body');
  });

  it('orders several licences deterministically, whatever the directory returns', () => {
    const one = modulesFixture([['node_modules/a', { 'LICENSE.md': 'bbb', 'LICENSE.txt': 'aaa' }]]);
    const two = modulesFixture([['node_modules/a', { 'LICENSE.txt': 'aaa', 'LICENSE.md': 'bbb' }]]);
    assert.equal(findLicenseText(one, 'node_modules/a'), findLicenseText(two, 'node_modules/a'));
  });

  it('ignores a NOTICE when collecting licence text', () => {
    const root = modulesFixture([['node_modules/xcode', { LICENSE: 'apache body', NOTICE: 'cordova notice' }]]);
    assert.equal(findLicenseText(root, 'node_modules/xcode'), 'apache body');
  });

  it('handles scoped package directories', () => {
    const root = modulesFixture([['node_modules/@scope/b', { LICENSE: 'scoped text' }]]);
    assert.equal(findLicenseText(root, 'node_modules/@scope/b'), 'scoped text');
  });

  it('resolves a NESTED install to its own copy, not the top-level one of the same name', () => {
    // 157 entries in apps/goodparts/package-lock.json are nested. Resolving by name found the
    // top-level copy — a different VERSION — and attached its license text to the nested entry.
    const root = modulesFixture([
      ['node_modules/@expo/cli', { LICENSE: 'top-level v1 text' }],
      ['node_modules/expo/node_modules/@expo/cli', { LICENSE: 'nested v57 text' }],
    ]);
    assert.equal(findLicenseText(root, 'node_modules/expo/node_modules/@expo/cli'), 'nested v57 text');
    assert.equal(findLicenseText(root, 'node_modules/@expo/cli'), 'top-level v1 text');
  });

  it('returns null when the package ships no license file, rather than inventing one', () => {
    const root = modulesFixture([['node_modules/a', { 'package.json': '{}' }]]);
    assert.equal(findLicenseText(root, 'node_modules/a'), null);
  });

  it('returns null for a package that is not installed', () => {
    assert.equal(findLicenseText(modulesFixture([]), 'node_modules/missing'), null);
  });
});

describe('findVendoredLicences', () => {
  // GOO-646. Third-party code vendored INSIDE a dependency carries its own licence and holder,
  // below the package root where findLicenseText does not look.

  it('finds a licence file below the package root, with where it sits', () => {
    const root = modulesFixture([
      ['node_modules/expo-updates', { LICENSE: 'MIT, Expo', 'vendor/bspatch/LICENSE': 'BSD-2-Clause, Colin Percival' }],
    ]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/expo-updates'), [
      { path: 'vendor/bspatch/LICENSE', text: 'BSD-2-Clause, Colin Percival' },
    ]);
  });

  it('does not treat the root licence as vendored', () => {
    const root = modulesFixture([['node_modules/a', { LICENSE: 'MIT, A' }]]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), []);
  });

  it('skips a nested node_modules, which is its own package with its own entry', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'node_modules/b/LICENSE': 'MIT, B' }],
    ]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), []);
  });

  it('drops a nested copy of the package\'s own licence, which attributes no one new', () => {
    // @bcoe/v8-coverage ships dist/lib/LICENSE.md byte-identical to its root LICENSE.md.
    const root = modulesFixture([
      ['node_modules/a', { 'LICENSE.md': 'MIT, Charles Samborski', 'dist/lib/LICENSE.md': 'MIT, Charles Samborski' }],
    ]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), []);
  });

  it('keeps one copy of a vendored licence repeated under two paths', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'x/LICENSE': 'BSD, Z', 'y/LICENSE': 'BSD, Z' }],
    ]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), [{ path: 'x/LICENSE', text: 'BSD, Z' }]);
  });

  it('orders by path, so the output does not depend on the order the filesystem returns', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'z/LICENSE': 'Z', 'b/LICENSE': 'B', 'm/deep/LICENSE': 'M' }],
    ]);
    assert.deepEqual(
      findVendoredLicences(root, 'node_modules/a').map((v) => v.path),
      ['b/LICENSE', 'm/deep/LICENSE', 'z/LICENSE'],
    );
  });

  it('does not follow symlinks, which would make the result depend on the machine', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A' }],
      ['elsewhere', { LICENSE: 'reached through a link' }],
    ]);
    symlinkSync(path.join(root, 'elsewhere'), path.join(root, 'node_modules/a/linked'));
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), []);
  });

  it('applies the same filename rule as the root scan, so source files are never read as licences', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'vendor/license-check.js': 'code', 'vendor/LICENSE-MIT': 'MIT, V' }],
    ]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/a'), [{ path: 'vendor/LICENSE-MIT', text: 'MIT, V' }]);
  });

  it('returns nothing for a package that is not installed', () => {
    const root = modulesFixture([]);
    assert.deepEqual(findVendoredLicences(root, 'node_modules/missing'), []);
  });
});

describe('buildNotices', () => {
  it('deduplicates identical license texts and points packages at the shared id', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'same text' }],
      ['node_modules/b', { LICENSE: 'same text' }],
      ['node_modules/c', { LICENSE: 'different' }],
    ]);
    const notices = buildNotices([pkg('a'), pkg('b'), pkg('c')], root);
    assert.equal(Object.keys(notices.texts).length, 2);
    const [a, b, c] = notices.packages;
    assert.equal(a.text, b.text);
    assert.notEqual(a.text, c.text);
    assert.equal(notices.texts[a.text], 'same text');
  });

  it('omits dev-only packages entirely', () => {
    const root = modulesFixture([
      ['node_modules/ships', { LICENSE: 'x' }],
      ['node_modules/tooling', { LICENSE: 'y' }],
    ]);
    const notices = buildNotices([pkg('ships'), pkg('tooling', { dev: true })], root);
    assert.deepEqual(
      notices.packages.map((p) => p.name),
      ['ships'],
    );
  });

  it('lists packages with no license text explicitly instead of dropping them', () => {
    const root = modulesFixture([['node_modules/silent', { 'package.json': '{}' }]]);
    const notices = buildNotices([pkg('silent', { license: 'Apache-2.0' })], root);
    assert.equal(notices.packages[0].text, null);
    assert.deepEqual(notices.withoutText, [{ name: 'silent', version: '1.0.0', license: 'Apache-2.0' }]);
  });

  it('lists excluded host binaries rather than dropping them silently', () => {
    const root = modulesFixture([['node_modules/fsevents', { LICENSE: 'darwin only' }]]);
    const notices = buildNotices([pkg('fsevents', { os: ['darwin'], optional: true })], root);
    assert.deepEqual(notices.packages, []);
    assert.deepEqual(notices.platformSpecific, [
      { name: 'fsevents', version: '1.0.0', license: 'MIT', os: ['darwin'], cpu: null },
    ]);
  });

  it('produces the same document whichever host generated it', () => {
    // The host-dependence bug, end to end: a darwin machine has the darwin binary on disk and a
    // linux one does not, but the lockfile lists both, so the output must not differ.
    const darwin = modulesFixture([
      ['node_modules/react', { LICENSE: 'react text' }],
      ['node_modules/lightningcss-darwin-arm64', { LICENSE: 'darwin binary text' }],
    ]);
    const linux = modulesFixture([
      ['node_modules/react', { LICENSE: 'react text' }],
      ['node_modules/lightningcss-linux-x64-gnu', { LICENSE: 'linux binary text' }],
    ]);
    const packages = [
      pkg('react'),
      pkg('lightningcss-darwin-arm64', { os: ['darwin'], cpu: ['arm64'], optional: true }),
      pkg('lightningcss-linux-x64-gnu', { os: ['linux'], cpu: ['x64'], optional: true }),
    ];
    assert.deepEqual(buildNotices(packages, darwin), buildNotices(packages, linux));
  });

  it('applies the recorded licence election to its output, in both packages and withoutText', () => {
    // buildNotices calls electedLicense; without an assertion HERE, a regression removing that
    // call leaves every test green while the acknowledgements data reverts to raw compound
    // expressions like "(BSD-3-Clause OR GPL-2.0)", which tell a reader nothing.
    const root = modulesFixture([['node_modules/node-forge', { LICENSE: 'forge dual text' }]]);
    const notices = buildNotices(
      [
        pkg('node-forge', { license: '(BSD-3-Clause OR GPL-2.0)' }),
        // ships no licence file, so it lands in withoutText - which must carry the election too
        pkg('fb-dotslash', { license: '(MIT OR Apache-2.0)' }),
      ],
      root,
    );
    assert.deepEqual(
      notices.packages.map((p) => [p.name, p.license]),
      [
        ['fb-dotslash', 'MIT'],
        ['node-forge', 'BSD-3-Clause'],
      ],
    );
    assert.deepEqual(notices.withoutText, [{ name: 'fb-dotslash', version: '1.0.0', license: 'MIT' }]);
  });

  it('leaves a conjunctive expression intact, because it elects nothing', () => {
    const root = modulesFixture([['node_modules/@expo-google-fonts/material-symbols', { LICENSE: 'mit wrapper' }]]);
    const notices = buildNotices([pkg('@expo-google-fonts/material-symbols', { license: 'MIT AND Apache-2.0' })], root);
    assert.equal(notices.packages[0].license, 'MIT AND Apache-2.0');
  });

  it('is stable across runs and independent of input order', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'ta' }],
      ['node_modules/b', { LICENSE: 'tb' }],
    ]);
    const forward = buildNotices([pkg('a'), pkg('b')], root);
    const reverse = buildNotices([pkg('b'), pkg('a')], root);
    assert.deepEqual(forward, reverse);
    assert.deepEqual(JSON.stringify(forward), JSON.stringify(buildNotices([pkg('a'), pkg('b')], root)));
  });

  it('reports the coverage split, so the number is never quoted without its matcher', () => {
    const root = modulesFixture([
      ['node_modules/has', { LICENSE: 'x' }],
      ['node_modules/hasnt', { 'package.json': '{}' }],
    ]);
    const notices = buildNotices([pkg('has'), pkg('hasnt')], root);
    assert.deepEqual(notices.coverage, {
      packages: 2,
      withText: 1,
      withoutText: 1,
      uniqueTexts: 1,
      platformSpecific: 0,
      notices: 0,
      vendored: 0,
    });
  });
});

describe('Apache-2.0 NOTICE overrides', () => {
  const OVERRIDES = {
    'xcode@3.0.1': { upstream: 'github:apache/cordova-node-xcode', url: 'https://example/NOTICE', text: 'Apache Cordova\nCopyright 2012-2020' },
  };

  it('attaches a captured NOTICE to the package it was captured for', () => {
    const root = modulesFixture([['node_modules/xcode', { LICENSE: 'apache license body' }]]);
    const notices = buildNotices([pkg('xcode', { version: '3.0.1', license: 'Apache-2.0' })], root, OVERRIDES);
    assert.equal(notices.packages[0].notice, 'Apache Cordova\nCopyright 2012-2020');
    assert.equal(notices.coverage.notices, 1);
  });

  it('does not attach a NOTICE to a package that has none', () => {
    const root = modulesFixture([['node_modules/react', { LICENSE: 'mit' }]]);
    const notices = buildNotices([pkg('react')], root, OVERRIDES);
    assert.equal(notices.packages[0].notice, null);
    assert.equal(notices.coverage.notices, 0);
  });

  it('stops matching when the version moves, so a bump cannot silently carry stale attribution', () => {
    // The whole point of keying on name@version. Apache 4(d) obliges propagating the NOTICE of
    // the version actually distributed; an upstream can add, change or drop one between releases.
    const root = modulesFixture([['node_modules/xcode', { LICENSE: 'apache license body' }]]);
    const bumped = buildNotices([pkg('xcode', { version: '3.1.0', license: 'Apache-2.0' })], root, OVERRIDES);
    assert.equal(bumped.packages[0].notice, null);
  });

  it('reports an override whose package@version is no longer installed', () => {
    // Silent staleness is the failure this guards: the sweep said "xcode@3.0.1 has a NOTICE", the
    // dependency moved, and the record now describes something that is not shipped.
    const installed = [pkg('xcode', { version: '3.1.0', license: 'Apache-2.0' })];
    assert.deepEqual(staleNoticeKeys(installed, OVERRIDES), ['xcode@3.0.1']);
    assert.deepEqual(staleNoticeKeys([pkg('xcode', { version: '3.0.1', license: 'Apache-2.0' })], OVERRIDES), []);
  });

  it('treats a dev-only package as not installed for staleness purposes', () => {
    const devOnly = [pkg('xcode', { version: '3.0.1', license: 'Apache-2.0', dev: true })];
    assert.deepEqual(staleNoticeKeys(devOnly, OVERRIDES), ['xcode@3.0.1']);
  });
});

describe('upstream licence text overrides', () => {
  // These packages ship NO licence file, so the text came from upstream (GOO-644). MIT requires
  // the COPYRIGHT NOTICE reproduced, not just the permission body, so the copyright line is the
  // part that matters — a bare template would satisfy nothing.
  const LICENCES = {
    'metro@0.84.4': {
      upstream: 'https://github.com/facebook/metro',
      url: 'https://example/LICENSE',
      copyrightLine: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
      text: 'MIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.\n\nPermission is hereby granted...',
    },
  };

  it('fills in text for a package that ships none, and takes it out of withoutText', () => {
    const root = modulesFixture([['node_modules/metro', { 'package.json': '{}' }]]);
    const notices = buildNotices([pkg('metro', { version: '0.84.4' })], root, {}, LICENCES);
    assert.ok(notices.packages[0].text, 'the swept text should be attached');
    assert.deepEqual(notices.withoutText, [], 'it no longer ships nothing');
    assert.equal(notices.texts[notices.packages[0].text].includes('Meta Platforms'), true);
  });

  it('records where the text came from, since it is not in the tarball', () => {
    const root = modulesFixture([['node_modules/metro', { 'package.json': '{}' }]]);
    const notices = buildNotices([pkg('metro', { version: '0.84.4' })], root, {}, LICENCES);
    assert.equal(notices.packages[0].textFrom, 'https://github.com/facebook/metro');
  });

  it('never overrides a licence the package actually ships', () => {
    // The tarball is the better source when it has one: it is what was distributed to us.
    const root = modulesFixture([['node_modules/metro', { LICENSE: 'the real shipped text' }]]);
    const notices = buildNotices([pkg('metro', { version: '0.84.4' })], root, {}, LICENCES);
    assert.equal(notices.texts[notices.packages[0].text], 'the real shipped text');
    assert.equal(notices.packages[0].textFrom, null);
  });

  it('stops matching when the version moves', () => {
    const root = modulesFixture([['node_modules/metro', { 'package.json': '{}' }]]);
    const bumped = buildNotices([pkg('metro', { version: '0.85.0' })], root, {}, LICENCES);
    assert.equal(bumped.packages[0].text, null);
    assert.equal(bumped.withoutText.length, 1);
  });

  it('reports an override whose package@version is no longer installed', () => {
    const installed = [pkg('metro', { version: '0.85.0' })];
    assert.deepEqual(staleLicenceKeys(installed, LICENCES), ['metro@0.84.4']);
    assert.deepEqual(staleLicenceKeys([pkg('metro', { version: '0.84.4' })], LICENCES), []);
  });
});

describe('the CI gate', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');

  /**
   * The body of one top-level job, from `  <name>:` to the next key at the same indent.
   *
   * Scoping matters: `ci` and `deps` both declare `runs-on: [self-hosted, linux]`, so an
   * assertion that merely greps the whole file passes when the `ci` job alone is moved to a
   * hosted runner, because `deps` still satisfies it. Every assertion below is anchored to the
   * job that actually contains the gate.
   */
  function job(name) {
    const start = ci.search(new RegExp(`^  ${name}:$`, 'm'));
    assert.ok(start >= 0, `ci.yml has no job named ${name}`);
    const rest = ci.slice(start + 1);
    const next = rest.search(/^ {2}[a-z][a-z0-9_-]*:$/m);
    return next < 0 ? rest : rest.slice(0, next);
  }

  const ciJob = job('ci');

  // Every path the gate READS. The repo's own rule is that a filter must cover every file its
  // workflow reads, not just its directory — and this gate reads three things in three places.
  const GATE_INPUTS = [
    'apps/goodparts/package-lock.json',
    'apps/goodparts/node_modules',
    'apps/goodparts/src/data/third-party-notices.json',
    'scripts/generate-notices.mjs',
    'scripts/check-licenses.mjs',
  ];

  it('lives in the ci job, not somewhere else in the workflow', () => {
    assert.ok(ciJob.includes('name: Check third-party notices are current'), 'the gate is not inside jobs.ci');
  });

  it('runs the staleness check after the install, because license text lives in node_modules', () => {
    const install = ciJob.indexOf('name: Install dependencies');
    const gate = ciJob.indexOf('name: Check third-party notices are current');
    assert.ok(gate > 0 && install > 0, 'ci job is missing the install step or the gate');
    assert.ok(
      gate > install,
      'the notices gate must run AFTER `npm ci` — no lockfile records license text, so it cannot run before',
    );
  });

  it('does not ride the license step, which deliberately runs before the install', () => {
    const licenseStep = ciJob.slice(
      ciJob.indexOf('name: Check dependency licenses'),
      ciJob.indexOf('name: Install dependencies'),
    );
    assert.equal(
      licenseStep.includes('--check'),
      false,
      'the pre-install license step cannot host the notices gate; node_modules does not exist yet there',
    );
  });

  it('is not skipped by the detect step for any path it reads', () => {
    // The detect step is an IGNORE list, so it fails toward running. This pins that none of the
    // gate's inputs is ever added to it: if one were, the gate would silently stop running on
    // exactly the changes it exists to catch, and CI would still be green.
    const match = ciJob.match(/^\s*ignore='(.+)'$/m);
    assert.ok(match, 'could not find the detect step ignore pattern in the ci job');
    const ignore = new RegExp(match[1]);
    for (const input of GATE_INPUTS) {
      assert.equal(ignore.test(input), false, `${input} is ignored by the detect step, so the gate would not run`);
    }
  });

  it('runs the ci job itself on a GitHub-hosted runner', () => {
    // Anchored to jobs.ci. The repo lives on a personal account, which has no account-level
    // self-hosted runners: a self-hosted label here would leave this required check queued forever.
    const runsOn = ciJob.match(/^\s*runs-on:\s*(.+)$/m);
    assert.ok(runsOn, 'jobs.ci declares no runs-on');
    assert.equal(runsOn[1].trim(), 'ubuntu-latest', 'jobs.ci must run on a GitHub-hosted runner');
  });
});

describe('vendored attributions in the notices document', () => {
  it('attaches each vendored licence to its package, alongside the package\'s own', () => {
    const root = modulesFixture([
      ['node_modules/expo-router', { LICENSE: 'MIT, Expo', 'vendor/react-helmet-async/LICENSE': 'Apache-2.0, NYT' }],
    ]);
    const doc = buildNotices([pkg('expo-router')], root);
    const [entry] = doc.packages;
    assert.equal(doc.texts[entry.text], 'MIT, Expo');
    assert.equal(entry.vendored.length, 1);
    assert.equal(entry.vendored[0].path, 'vendor/react-helmet-async/LICENSE');
    assert.equal(doc.texts[entry.vendored[0].text], 'Apache-2.0, NYT');
  });

  it('gives every package a vendored list, empty when there is none, so the shape is uniform', () => {
    const root = modulesFixture([['node_modules/a', { LICENSE: 'MIT, A' }]]);
    assert.deepEqual(buildNotices([pkg('a')], root).packages[0].vendored, []);
  });

  it('shares one text entry when a vendored licence matches another package\'s', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'vendor/LICENSE': 'MIT, Shared' }],
      ['node_modules/b', { LICENSE: 'MIT, Shared' }],
    ]);
    const doc = buildNotices([pkg('a'), pkg('b')], root);
    const a = doc.packages.find((p) => p.name === 'a');
    const b = doc.packages.find((p) => p.name === 'b');
    assert.equal(a.vendored[0].text, b.text);
  });

  it('counts vendored attributions in coverage, so growth shows up in review', () => {
    const root = modulesFixture([
      ['node_modules/a', { LICENSE: 'MIT, A', 'x/LICENSE': 'X', 'y/LICENSE': 'Y' }],
      ['node_modules/b', { LICENSE: 'MIT, B' }],
    ]);
    assert.equal(buildNotices([pkg('a'), pkg('b')], root).coverage.vendored, 2);
  });

  it('does not repeat a vendored licence that matches the package\'s UPSTREAM-SWEPT text', () => {
    // @react-native/debugger-frontend ships no root licence, so its text comes from the upstream
    // sweep (GOO-644) -- and the file vendored at dist/third-party/LICENSE is that same text. The
    // tarball-root comparison alone could not see it, so it was attributed twice.
    const root = modulesFixture([
      ['node_modules/a', { 'dist/third-party/LICENSE': 'BSD-3-Clause, Meta; The Chromium Authors' }],
    ]);
    const overrides = {
      'a@1.0.0': { text: 'BSD-3-Clause, Meta; The Chromium Authors', upstream: 'https://example.test/a' },
    };
    const [entry] = buildNotices([pkg('a')], root, {}, overrides).packages;
    assert.equal(entry.textFrom, 'https://example.test/a');
    assert.deepEqual(entry.vendored, []);
  });

  it('still attributes vendored code in a package whose own root ships no licence', () => {
    const root = modulesFixture([['node_modules/a', { 'third-party/LICENSE': 'BSD, Upstream' }]]);
    const doc = buildNotices([pkg('a')], root);
    assert.equal(doc.withoutText.length, 1);
    assert.equal(doc.texts[doc.packages[0].vendored[0].text], 'BSD, Upstream');
  });
});
