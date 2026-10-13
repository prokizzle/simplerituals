import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXCEPTIONS,
  LICENSE_CHOICES,
  NO_LICENSE,
  checkLockfiles,
  electedLicense,
  inventory,
  isCompound,
  isAllowedExpression,
  licenseOf,
  lockfilePackages,
  renderInventory,
  report,
  trackedLockfiles,
} from './check-licenses.mjs';

const lock = (packages) => JSON.stringify({ lockfileVersion: 3, packages });

describe('isAllowedExpression', () => {
  it('accepts a single allowed identifier', () => {
    assert.equal(isAllowedExpression('MIT'), true);
  });

  it('rejects copyleft identifiers', () => {
    assert.equal(isAllowedExpression('GPL-3.0-only'), false);
    assert.equal(isAllowedExpression('AGPL-3.0-or-later'), false);
  });

  it('accepts an OR when either side is allowed', () => {
    assert.equal(isAllowedExpression('(BSD-3-Clause OR GPL-2.0)'), true);
    assert.equal(isAllowedExpression('GPL-2.0 OR MIT'), true);
  });

  it('rejects an AND when one side is not allowed', () => {
    assert.equal(isAllowedExpression('Apache-2.0 AND LGPL-3.0-or-later'), false);
    assert.equal(isAllowedExpression('MIT AND Apache-2.0'), true);
  });

  it('respects parentheses', () => {
    assert.equal(isAllowedExpression('GPL-2.0 AND (MIT OR ISC)'), false);
    assert.equal(isAllowedExpression('(GPL-2.0 OR MIT) AND ISC'), true);
  });

  it('treats malformed expressions and WITH clauses as not allowed', () => {
    assert.equal(isAllowedExpression('(MIT'), false);
    assert.equal(isAllowedExpression('MIT OR'), false);
    assert.equal(isAllowedExpression('MIT OR OR ISC'), false);
    assert.equal(isAllowedExpression('MIT AND AND ISC'), false);
    assert.equal(isAllowedExpression('OR MIT'), false);
    assert.equal(isAllowedExpression('GPL-2.0 WITH Classpath-exception-2.0'), false);
    assert.equal(isAllowedExpression(NO_LICENSE), false);
  });
});

describe('licenseOf', () => {
  it('reads the string, object and missing forms', () => {
    assert.equal(licenseOf({ license: 'MIT' }), 'MIT');
    assert.equal(licenseOf({ license: { type: 'ISC' } }), 'ISC');
    assert.equal(licenseOf({}), NO_LICENSE);
  });
});

describe('lockfilePackages', () => {
  it('skips the root, links and first-party file: packages, and names nested packages', () => {
    const packages = lockfilePackages(
      lock({
        '': { name: 'app' },
        '../becomingone': { version: '1.0.0' },
        'node_modules/linked': { link: true },
        'node_modules/a': { version: '1.0.0', license: 'MIT' },
        'node_modules/a/node_modules/@scope/b': { version: '2.0.0', license: 'ISC', dev: true },
      }),
    );
    assert.deepEqual(packages, [
      { name: 'a', version: '1.0.0', license: 'MIT', dev: false },
      { name: '@scope/b', version: '2.0.0', license: 'ISC', dev: true },
    ]);
    // The gate projection drops `path`; the inventory keeps it. Pinned in generate-notices tests.
  });

  it('keeps the gate projection to four fields, so a violation shape cannot drift', () => {
    const packages = lockfilePackages(
      lock({ 'node_modules/a': { version: '1.0.0', license: 'MIT', devOptional: true, optional: true } }),
    );
    assert.deepEqual(packages, [{ name: 'a', version: '1.0.0', license: 'MIT', dev: false }]);
  });

  it('refuses a v1 lockfile instead of reading it as empty', () => {
    const v1 = JSON.stringify({ lockfileVersion: 1, dependencies: { 'gpl-lib': { version: '1.0.0' } } });
    assert.throws(() => lockfilePackages(v1), /unsupported lockfileVersion 1/);
    assert.throws(() => lockfilePackages(JSON.stringify({ dependencies: {} })), /unsupported lockfileVersion undefined/);
  });

  it('refuses a lockfile version newer than v3 even with a packages map', () => {
    const v4 = JSON.stringify({ lockfileVersion: 4, packages: { 'node_modules/a': { version: '1.0.0', license: 'MIT' } } });
    assert.throws(() => lockfilePackages(v4), /unsupported lockfileVersion 4/);
    assert.throws(() => lockfilePackages(JSON.stringify({ lockfileVersion: '3', packages: {} })), /unsupported lockfileVersion "3"/);
  });

  it('refuses a v2+ lockfile with no packages map', () => {
    assert.throws(() => lockfilePackages(JSON.stringify({ lockfileVersion: 3 })), /no `packages` map/);
  });
});

describe('checkLockfiles', () => {
  const exceptions = [{ name: /^mpl-tool$/, license: 'MPL-2.0', lockfiles: ['l'], reason: 'test' }];

  it('reports a package outside the allowlist with its lockfile', () => {
    const { violations } = checkLockfiles(
      [{ label: 'apps/x/package-lock.json', text: lock({ 'node_modules/gpl-lib': { version: '1.2.3', license: 'GPL-3.0' } }) }],
      { exceptions },
    );
    assert.deepEqual(violations, [
      { lockfile: 'apps/x/package-lock.json', name: 'gpl-lib', version: '1.2.3', license: 'GPL-3.0', dev: false },
    ]);
  });

  it('accepts an exception only for the exact license it was reviewed under', () => {
    const reviewed = checkLockfiles(
      [{ label: 'l', text: lock({ 'node_modules/mpl-tool': { version: '1.0.0', license: 'MPL-2.0' } }) }],
      { exceptions },
    );
    assert.deepEqual(reviewed.violations, []);
    assert.deepEqual(reviewed.unusedExceptions, []);

    const relicensed = checkLockfiles(
      [{ label: 'l', text: lock({ 'node_modules/mpl-tool': { version: '2.0.0', license: 'AGPL-3.0' } }) }],
      { exceptions },
    );
    assert.equal(relicensed.violations.length, 1);
  });

  it('accepts an exception only in the lockfiles it was reviewed for', () => {
    const lgpl = [
      { name: /^@img\/sharp-libvips-.+$/, license: 'LGPL-3.0-or-later', lockfiles: ['apps/web/package-lock.json'], reason: 'test' },
    ];
    const pkg = lock({ 'node_modules/@img/sharp-libvips-linux-x64': { version: '1.0.0', license: 'LGPL-3.0-or-later' } });
    const { violations, unusedExceptions } = checkLockfiles(
      [
        { label: 'apps/web/package-lock.json', text: pkg },
        { label: 'apps/mobile/package-lock.json', text: pkg },
      ],
      { exceptions: lgpl },
    );
    assert.deepEqual(violations, [
      {
        lockfile: 'apps/mobile/package-lock.json',
        name: '@img/sharp-libvips-linux-x64',
        version: '1.0.0',
        license: 'LGPL-3.0-or-later',
        dev: false,
      },
    ]);
    assert.deepEqual(unusedExceptions, []);
  });

  it('rejects an exception that names no lockfiles', () => {
    assert.throws(
      () => checkLockfiles([{ label: 'l', text: lock({}) }], { exceptions: [{ name: /^x$/, license: 'MPL-2.0', reason: 'test' }] }),
      /exception \/\^x\$\/ \(MPL-2\.0\) must list the lockfiles it covers/,
    );
  });

  it('lists exceptions that matched nothing', () => {
    const { unusedExceptions } = checkLockfiles([{ label: 'l', text: lock({}) }], { exceptions });
    assert.deepEqual(unusedExceptions, exceptions);
  });

  it('fails closed on an unsupported lockfile, naming it', () => {
    assert.throws(
      () => checkLockfiles([{ label: 'apps/old/package-lock.json', text: JSON.stringify({ lockfileVersion: 1 }) }]),
      /^Error: apps\/old\/package-lock\.json: unsupported lockfileVersion 1/,
    );
  });
});

describe('report', () => {
  const lockfiles = [{ label: 'l' }];
  const stale = [{ name: /^old$/, license: 'MPL-2.0' }];

  it('keeps --json stdout parseable when an exception is unused, sending the note to stderr', () => {
    const { stdout, stderr, exitCode } = report({ lockfiles, violations: [], unusedExceptions: stale }, { json: true });
    assert.deepEqual(JSON.parse(stdout), { violations: [], unusedExceptions: [{ name: '/^old$/', license: 'MPL-2.0' }] });
    assert.match(stderr, /note: exception \/\^old\$\/ \(MPL-2\.0\) matched nothing/);
    assert.equal(exitCode, 0);
  });

  it('keeps --json stdout parseable with violations', () => {
    const violations = [{ lockfile: 'l', name: 'g', version: '1', license: 'GPL-3.0', dev: false }];
    const { stdout, stderr, exitCode } = report({ lockfiles, violations, unusedExceptions: stale }, { json: true });
    assert.deepEqual(JSON.parse(stdout).violations, violations);
    assert.match(stderr, /1 package\(s\) declare a license outside the allowlist/);
    assert.equal(exitCode, 1);
  });

  it('prints notes and the OK line to stdout in text mode', () => {
    const { stdout, stderr, exitCode } = report({ lockfiles, violations: [], unusedExceptions: stale });
    assert.match(stdout, /^note: exception .*\nLicenses OK across 1 lockfiles: l\.\n$/);
    assert.equal(stderr, '');
    assert.equal(exitCode, 0);
  });
});

describe('inventory', () => {
  it('returns every installed package per lockfile, keeping the surfaces apart', () => {
    const result = inventory([
      { label: 'b/package-lock.json', text: lock({ 'node_modules/z': { version: '1.0.0', license: 'MIT' } }) },
      { label: 'a/package-lock.json', text: lock({ 'node_modules/y': { version: '2.0.0', license: 'ISC', dev: true } }) },
    ]);
    assert.deepEqual(result, {
      lockfiles: [
        {
          lockfile: 'a/package-lock.json',
          packages: [
            { name: 'y', path: 'node_modules/y', version: '2.0.0', license: 'ISC', dev: true, optional: false, devOptional: false, os: null, cpu: null },
          ],
        },
        {
          lockfile: 'b/package-lock.json',
          packages: [
            { name: 'z', path: 'node_modules/z', version: '1.0.0', license: 'MIT', dev: false, optional: false, devOptional: false, os: null, cpu: null },
          ],
        },
      ],
    });
  });

  it('orders lockfiles and packages stably, so a regenerated inventory diffs cleanly', () => {
    const text = lock({
      'node_modules/b': { version: '1.0.0', license: 'MIT' },
      'node_modules/a': { version: '2.0.0', license: 'MIT' },
      'node_modules/a/node_modules/a': { version: '1.0.0', license: 'MIT' },
      'node_modules/@scope/a': { version: '1.0.0', license: 'MIT' },
    });
    const once = inventory([{ label: 'l', text }]);
    const twice = inventory([{ label: 'l', text }]);
    assert.deepEqual(once, twice);
    assert.deepEqual(
      once.lockfiles[0].packages.map((p) => `${p.name}@${p.version}`),
      ['@scope/a@1.0.0', 'a@1.0.0', 'a@2.0.0', 'b@1.0.0'],
    );
  });

  it('excludes first-party local packages, which are not third-party notices', () => {
    const result = inventory([
      {
        label: 'l',
        text: lock({
          '': { name: 'app' },
          'packages/meditation-audio': { version: '1.0.0', license: 'MIT' },
          '../becomingone/packages/meditation-popup': { version: '1.0.0', license: 'MIT' },
          'node_modules/@feelingmindful/meditation-audio': { link: true, resolved: 'packages/meditation-audio' },
          'node_modules/real-dep': { version: '1.0.0', license: 'MIT' },
        }),
      },
    ]);
    assert.deepEqual(
      result.lockfiles[0].packages.map((p) => p.name),
      ['real-dep'],
    );
  });

  it('records a missing license as NONE rather than dropping the package', () => {
    const result = inventory([{ label: 'l', text: lock({ 'node_modules/mystery': { version: '1.0.0' } }) }]);
    assert.deepEqual(result.lockfiles[0].packages, [
      { name: 'mystery', path: 'node_modules/mystery', version: '1.0.0', license: NO_LICENSE, dev: false, optional: false, devOptional: false, os: null, cpu: null },
    ]);
  });

  it('totally orders duplicate name@version entries that differ only in their flags', () => {
    // semver@6.3.1 occurs eleven times in apps/becomingone/package-lock.json, some `dev` and
    // some not, because npm hoists a copy under each dependent. A comparator keyed on
    // name+version alone returns 0 for these and leaves their order to `Object.entries`.
    const build = (order) => lock(Object.fromEntries(order.map(([k, v]) => [k, v])));
    const a = build([
      ['node_modules/x/node_modules/semver', { version: '6.3.1', license: 'ISC', dev: true }],
      ['node_modules/y/node_modules/semver', { version: '6.3.1', license: 'ISC' }],
    ]);
    const b = build([
      ['node_modules/y/node_modules/semver', { version: '6.3.1', license: 'ISC' }],
      ['node_modules/x/node_modules/semver', { version: '6.3.1', license: 'ISC', dev: true }],
    ]);
    assert.deepEqual(inventory([{ label: 'l', text: a }]), inventory([{ label: 'l', text: b }]));
    assert.deepEqual(
      inventory([{ label: 'l', text: a }]).lockfiles[0].packages.map((p) => p.path),
      ['node_modules/x/node_modules/semver', 'node_modules/y/node_modules/semver'],
    );
  });

  it('emits npm reachability flags verbatim instead of collapsing them into dev', () => {
    // devOptional means BOTH a dev dependency and an optional dependency of a non-dev
    // dependency, so it is neither cleanly dev nor cleanly runtime. 173 of GoodParts' 1057
    // packages carry it; the generator decides what to do with them, not this function.
    const result = inventory([
      {
        label: 'l',
        text: lock({
          'node_modules/dev-only': { version: '1.0.0', license: 'MIT', dev: true },
          'node_modules/opt-only': { version: '1.0.0', license: 'MIT', optional: true },
          'node_modules/dev-opt': { version: '1.0.0', license: 'MIT', devOptional: true },
          'node_modules/runtime': { version: '1.0.0', license: 'MIT' },
        }),
      },
    ]);
    assert.deepEqual(
      result.lockfiles[0].packages.map((p) => [p.name, p.dev, p.optional, p.devOptional]),
      [
        ['dev-only', true, false, false],
        ['dev-opt', false, false, true],
        ['opt-only', false, true, false],
        ['runtime', false, false, false],
      ],
    );
  });

  it('names the lockfile when one cannot be parsed', () => {
    assert.throws(
      () => inventory([{ label: 'broken/package-lock.json', text: JSON.stringify({ lockfileVersion: 1 }) }]),
      /broken\/package-lock\.json: unsupported lockfileVersion 1/,
    );
  });
});

describe('renderInventory', () => {
  it('writes only the JSON document to stdout and exits 0', () => {
    const result = renderInventory(inventory([{ label: 'l', text: lock({ 'node_modules/a': { version: '1.0.0', license: 'MIT' } }) }]));
    assert.equal(result.exitCode, 0);
    assert.equal(result.stderr, '');
    const parsed = JSON.parse(result.stdout);
    assert.deepEqual(parsed.lockfiles[0].packages, [
      { name: 'a', path: 'node_modules/a', version: '1.0.0', license: 'MIT', dev: false, optional: false, devOptional: false, os: null, cpu: null },
    ]);
  });

  it('reports the inventory regardless of whether a license is allowed', () => {
    const text = lock({ 'node_modules/gpl-lib': { version: '1.0.0', license: 'GPL-3.0-only' } });
    const parsed = JSON.parse(renderInventory(inventory([{ label: 'l', text }])).stdout);
    assert.deepEqual(parsed.lockfiles[0].packages, [
      { name: 'gpl-lib', path: 'node_modules/gpl-lib', version: '1.0.0', license: 'GPL-3.0-only', dev: false, optional: false, devOptional: false, os: null, cpu: null },
    ]);
  });
});

describe('LICENSE_CHOICES', () => {
  it('elects the permissive side of a disjunctive expression', () => {
    assert.equal(electedLicense({ name: 'node-forge', license: '(BSD-3-Clause OR GPL-2.0)' }), 'BSD-3-Clause');
    assert.equal(electedLicense({ name: 'type-fest', license: '(MIT OR CC0-1.0)' }), 'MIT');
    assert.equal(electedLicense({ name: 'fb-dotslash', license: '(MIT OR Apache-2.0)' }), 'MIT');
  });

  it('elects nothing for a conjunctive expression, because every side applies at once', () => {
    const material = { name: '@expo-google-fonts/material-symbols', license: 'MIT AND Apache-2.0' };
    assert.equal(electedLicense(material), 'MIT AND Apache-2.0');
    const choice = LICENSE_CHOICES.find((c) => c.expression === 'MIT AND Apache-2.0');
    assert.equal(choice.kind, 'conjunctive');
  });

  it('leaves a simple license untouched', () => {
    assert.equal(electedLicense({ name: 'react', license: 'MIT' }), 'MIT');
  });

  it('only applies an election to the packages it was reviewed for', () => {
    // The reason recorded for node-forge is about node-forge's own LICENSE file. It must not
    // silently bless some other package that happens to carry the same expression.
    assert.equal(electedLicense({ name: 'some-other-pkg', license: '(BSD-3-Clause OR GPL-2.0)' }), '(BSD-3-Clause OR GPL-2.0)');
  });

  it('records a reason and a kind for every election', () => {
    for (const choice of LICENSE_CHOICES) {
      assert.ok(choice.reason && choice.reason.length > 40, `${choice.expression} needs a real reason`);
      assert.ok(['disjunctive', 'conjunctive'].includes(choice.kind), `${choice.expression} needs a kind`);
      if (choice.kind === 'conjunctive') {
        assert.equal(choice.elected, choice.expression, 'a conjunctive expression elects nothing');
      } else {
        assert.equal(isCompound(choice.elected), false, 'a disjunctive election must name ONE license');
      }
    }
  });
});

describe('every compound license in the repository is accounted for', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  it('has an election or an exception for each, so a new dual-licensed dependency cannot land unreviewed', () => {
    // The gate this closes: isAllowedExpression accepts `(X OR MIT)` silently on the permissive
    // side, so before this test a new dual-licensed dependency reached production with nobody
    // choosing which grant the product relies on — and a notices screen publishes that choice.
    const unaccounted = [];
    for (const { label, text } of trackedLockfiles(root)) {
      for (const pkg of lockfilePackages(text)) {
        if (!isCompound(pkg.license) || pkg.license === NO_LICENSE) continue;
        const elected = LICENSE_CHOICES.some((c) => c.expression === pkg.license && c.packages.test(pkg.name));
        const excepted = EXCEPTIONS.some(
          (e) => e.name.test(pkg.name) && e.license === pkg.license && e.lockfiles.includes(label),
        );
        if (!elected && !excepted) unaccounted.push(`${label}: ${pkg.name} — ${pkg.license}`);
      }
    }
    assert.deepEqual([...new Set(unaccounted)], [], 'compound licenses with no recorded election or exception');
  });
});

describe('the repository', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  it('finds a lockfile for every surface', () => {
    const labels = trackedLockfiles(root).map((l) => l.label);
    for (const expected of [
      'apps/becomingone/package-lock.json',
      'apps/goodparts-web/package-lock.json',
      'apps/goodparts/package-lock.json',
      'apps/shanks-awareness/package-lock.json',
      'apps/shanks-web/package-lock.json',
      'apps/simplerituals/package-lock.json',
      'backend/firebase/functions/package-lock.json',
      'backend/worker/package-lock.json',
    ]) {
      assert.ok(labels.includes(expected), `missing ${expected}; found ${labels.join(', ')}`);
    }
  });

  it('scopes every exception to lockfiles that exist', () => {
    const labels = new Set(trackedLockfiles(root).map((l) => l.label));
    for (const exception of EXCEPTIONS) {
      for (const lockfile of exception.lockfiles) {
        assert.ok(labels.has(lockfile), `${exception.name} names ${lockfile}, which is not a tracked lockfile`);
      }
    }
  });

  it('has no dependency outside the allowlist and no stale exception', () => {
    const { violations, unusedExceptions } = checkLockfiles(trackedLockfiles(root));
    assert.deepEqual(violations, []);
    assert.deepEqual(
      unusedExceptions.map((e) => String(e.name)),
      [],
    );
  });
});
