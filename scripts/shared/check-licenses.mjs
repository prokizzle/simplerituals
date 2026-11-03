#!/usr/bin/env node
/**
 * Fails when any npm dependency, in any surface, declares a license outside the allowlist.
 *
 * The repository is proprietary and three of its apps ship as store binaries, so a strong
 * copyleft dependency (GPL, AGPL) bundled into an app would put the whole app under that
 * license. Nothing checked for one. This reads every tracked `package-lock.json` — there is
 * one per surface, because dependencies are deliberately not hoisted — and evaluates the
 * `license` npm recorded for each installed package. No install is needed, so it runs in
 * milliseconds before `npm ci`.
 *
 * A license outside ALLOWED can still be accepted, but only as a reviewed EXCEPTION naming
 * the package AND the exact license string. If that package later changes its license, the
 * exception stops matching and the check fails again, which is the point: the review was of
 * that license, not of the package forever.
 *
 * Not covered: CocoaPods and Gradle dependencies (the apps' `ios/` and `android/` are
 * generated at prebuild), Deno edge-function imports (`deno.lock` records no licenses), and
 * container base images.
 *
 * Trust model: the lockfile's `license` field is taken as npm recorded it from the registry.
 * The integrity hash covers the tarball, not that field, so a hand-edited lockfile could claim
 * MIT for a GPL package. That is out of scope on purpose. This guards against copyleft
 * arriving by accident, and a lockfile edit is part of the reviewed diff, just as an edit to
 * ALLOWED, EXCEPTIONS or the CI step would be. A post-install check would not raise that bar,
 * and the `ci` job installs only apps/goodparts, so it would cover one lockfile of nine.
 *
 * USAGE
 *   node scripts/check-licenses.mjs              # exit 0 = every package allowed or excepted
 *   node scripts/check-licenses.mjs --json       # machine-readable violations and stale exceptions
 *   node scripts/check-licenses.mjs --inventory  # every installed package, per lockfile
 *
 * INVENTORY MODE reports WHAT IS INSTALLED; the default and --json report WHETHER IT IS
 * ALLOWED. They are deliberately separate: --inventory exits 0 even when a package sits
 * outside the allowlist, because a notices generator needs the full picture including the
 * package that is about to fail the gate. Running the gate is still the gate's job, and the
 * CI step that does it is unchanged.
 *
 * The inventory carries no license TEXT. No lockfile records it — the field union across
 * every tracked lockfile here has `license` and nothing else — so text has to be harvested
 * from `node_modules` on disk, which needs an install and is a separate step (GOO-639).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Permissive licenses whose only obligation is attribution. SPDX identifiers. */
export const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-4.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'Python-2.0',
  'Unlicense',
]);

/** Recorded when a lockfile entry has no `license` field at all. */
export const NO_LICENSE = 'NONE';

/** Lockfiles of the store-shipped Expo apps. */
const MOBILE_LOCKFILES = ['apps/becomingone/package-lock.json', 'apps/goodparts/package-lock.json', 'apps/shanks-awareness/package-lock.json'];
/**
 * Lockfiles of the Next.js web surfaces: goodparts-web (server-rendered) and shanks-web (the
 * static Shanks Awareness Training marketing site). Neither ships to a device; sharp's libvips
 * reaches them only through Next.js image optimisation.
 */
const WEB_LOCKFILES = ['apps/goodparts-web/package-lock.json', 'apps/shanks-web/package-lock.json'];

/**
 * Reviewed packages outside ALLOWED. `name` matches the package name; `license` must equal
 * the lockfile's string exactly; `lockfiles` lists the only lockfiles the review covers, so a
 * reason that holds for one surface (sharp's LGPL libvips is fine server-side in the
 * Next.js web surfaces) does not silently bless the same package in a shipped mobile app.
 */
export const EXCEPTIONS = [
  {
    name: /^lightningcss(-.+)?$/,
    license: 'MPL-2.0',
    lockfiles: [
      ...MOBILE_LOCKFILES,
      'apps/simplerituals/package-lock.json',
      'apps/roster/package-lock.json',
      'backend/worker/package-lock.json',
      'backend/firebase/functions/package-lock.json',
    ],
    reason:
      'Build-time CSS compiler pulled in by @expo/metro-config in the Expo apps (including Simple Rituals and the Roster) and by vitest\'s vite (dev only) in the worker and the Firebase functions; not shipped in any bundle or image, and unmodified, so MPL file-level obligations do not arise.',
  },
  {
    name: /^@sentry\/cli(-.+)?$/,
    license: 'FSL-1.1-MIT',
    lockfiles: [...MOBILE_LOCKFILES, 'apps/simplerituals/package-lock.json', 'apps/roster/package-lock.json'],
    reason:
      'Build-time source-map upload tool for @sentry/react-native (the Roster since goodparts-3gt.3). Functional Source License only restricts building a competing product; each release becomes MIT after two years.',
  },
  {
    name: /^sentry$/,
    license: 'FSL-1.1-Apache-2.0',
    lockfiles: ['backend/worker/package-lock.json'],
    reason:
      'The `sentry` CLI, a hard dependency of @sentry/bundler-plugins, which @sentry/node 11 lists as a runtime dependency (GOO-801). The worker imports only the root `@sentry/node` entry, which never loads the bundler plugins (only the ./vite, ./rollup, ./webpack and ./esbuild subpaths do), and the package has no install script, so it sits unused in the image. Functional Source License only restricts building a competing product; each release becomes Apache-2.0 after two years.',
  },
  {
    name: /^@img\/sharp-libvips-.+$/,
    license: 'LGPL-3.0-or-later',
    lockfiles: WEB_LOCKFILES,
    reason:
      'libvips, loaded dynamically by sharp under Next.js image optimisation. Runs server-side only and is never distributed, which is what LGPL obligations attach to.',
  },
  {
    name: /^@img\/sharp-win32-.+$/,
    license: 'Apache-2.0 AND LGPL-3.0-or-later',
    lockfiles: WEB_LOCKFILES,
    reason: 'Prebuilt sharp binaries that bundle libvips; same server-side-only reasoning as @img/sharp-libvips-*.',
  },
  {
    name: /^@img\/sharp-wasm32$/,
    license: 'Apache-2.0 AND LGPL-3.0-or-later AND MIT',
    lockfiles: WEB_LOCKFILES,
    reason: 'WebAssembly sharp build that bundles libvips; same server-side-only reasoning as @img/sharp-libvips-*.',
  },
  {
    name: /^exit$/,
    license: NO_LICENSE,
    lockfiles: MOBILE_LOCKFILES,
    reason:
      'Jest dependency. It declares MIT through the legacy `licenses` array, which npm does not copy into the lockfile.',
  },
  {
    name: /^limiter$/,
    license: NO_LICENSE,
    lockfiles: ['backend/firebase/functions/package-lock.json'],
    reason:
      'Transitive dependency of jwks-rsa in the Firebase functions. The registry lists MIT, but this lockfile entry has no license field, so the gate sees NONE.',
  },
];

/**
 * Elections for compound SPDX expressions (GOO-641).
 *
 * WHY THIS IS NOT AN `EXCEPTIONS` ENTRY. An exception is consulted only when a license falls
 * OUTSIDE the allowlist. The expressions below are already accepted by
 * `isAllowedExpression` — an OR whose permissive side is allowed, or an AND whose sides all
 * are — so `checkLockfiles` never reaches for an exception, the entry would report as UNUSED,
 * and the repo test that asserts no stale exceptions would fail. The mechanisms are not
 * interchangeable: EXCEPTIONS records "we accept this despite the allowlist", this records
 * "the allowlist accepts it, and here is WHICH grant we rely on".
 *
 * It matters because a notices screen publishes the answer. Printing
 * "node-forge — (BSD-3-Clause OR GPL-2.0)" tells a reader nothing about which grant this
 * product takes; printing "BSD-3-Clause" is an assertion, and it should be a recorded one.
 *
 * A disjunctive election picks a side. A conjunctive expression elects nothing: every listed
 * license applies at once, and all of their obligations do too.
 */
export const LICENSE_CHOICES = [
  {
    expression: '(BSD-3-Clause OR GPL-2.0)',
    kind: 'disjunctive',
    elected: 'BSD-3-Clause',
    packages: /^node-forge$/,
    reason:
      "Upstream's own LICENSE says so: \"You may use the Forge project under the terms of either the BSD License or the GNU General Public License (GPL) Version 2. The BSD License is recommended for most projects.\" Production in all three shipped apps, so the GPL side is the one that would matter, and it is expressly not required.",
  },
  {
    expression: '(MIT OR CC0-1.0)',
    kind: 'disjunctive',
    elected: 'MIT',
    packages: /^type-fest$/,
    reason:
      'The package ships a single `license` file containing the MIT text and Sindre Sorhus\'s copyright, so MIT is the grant actually documented in the tarball. Production in all three apps at 0.21.3 and 0.7.1; 4.41.0 is dev-only in BecomingOne.',
  },
  {
    expression: '(MIT OR Apache-2.0)',
    kind: 'disjunctive',
    elected: 'MIT',
    packages: /^fb-dotslash$/,
    reason:
      'MIT elected as the simpler grant: Apache-2.0 would add a NOTICE propagation duty for no benefit here. The package ships NO license file of any name, so the text has to come from upstream — tracked with the other textless packages in GOO-642.',
  },
  {
    expression: 'MIT OR Apache-2.0',
    kind: 'disjunctive',
    elected: 'MIT',
    packages: /^@biomejs\/(biome|cli-.+)$/,
    reason:
      'Biome, the repo-wide linter, pinned in tools/biome. MIT elected as the simpler grant, as for fb-dotslash. A dev tool run in CI and never bundled into an app, so nothing is distributed; the package ships LICENSE-MIT.',
  },
  {
    expression: 'MIT AND Apache-2.0',
    kind: 'conjunctive',
    elected: 'MIT AND Apache-2.0',
    packages: /^@expo-google-fonts\/material-symbols$/,
    reason:
      'Not a choice. The wrapper is MIT (LICENSE, "Copyright (c) 2020 Expo") and the font itself is Apache-2.0 (LICENSE_FONT, 11,357 bytes), so BOTH sets of obligations apply and both texts must ship. The notices generator currently captures only LICENSE, so the Apache text is still missing — handed to GOO-642, which owns Apache NOTICE propagation.',
  },
  {
    expression: '(Apache-2.0 AND MIT)',
    kind: 'conjunctive',
    elected: '(Apache-2.0 AND MIT)',
    packages: /^posthog-js$/,
    reason:
      'Not a choice. The one LICENSE file carries both: the Apache-2.0 text for posthog-js itself ("Copyright 2020 Posthog / Hiberly, Inc.", "Copyright 2015 Mixpanel, Inc.") and the MIT text for the @posthog/core code it bundles. Both sets of obligations apply. goodparts-web only, in the cookieless website analytics on the marketing pages (goodparts-oe4).',
  },
  {
    expression: '(MPL-2.0 OR Apache-2.0)',
    kind: 'disjunctive',
    elected: 'Apache-2.0',
    packages: /^dompurify$/,
    reason:
      'Apache-2.0 elected: the tarball\'s LICENSE is the Apache-2.0 text (MPL-2.0 sits apart in LICENSE-MPL), and it avoids MPL\'s file-level copyleft. Reaches goodparts-web as a dependency of posthog-js (goodparts-oe4).',
  },
];

/** The license a package is published under, after any recorded election. */
export function electedLicense(pkg) {
  const choice = LICENSE_CHOICES.find((c) => c.expression === pkg.license && c.packages.test(pkg.name));
  return choice ? choice.elected : pkg.license;
}

/** An SPDX expression with more than one license in it. */
export function isCompound(expression) {
  return !/^[A-Za-z0-9.\-+]+$/.test(expression.trim());
}

/**
 * Whether an SPDX expression is satisfied by the allowlist: OR needs one allowed side, AND
 * needs both, parentheses group. `WITH` exceptions and unknown tokens count as not allowed.
 */
export function isAllowedExpression(expression, allowed = ALLOWED) {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;

  const parseTerm = () => {
    const token = tokens[position++];
    if (token === '(') {
      const value = parseOr();
      if (tokens[position++] !== ')') throw new Error(`Unbalanced parentheses in "${expression}"`);
      return value;
    }
    if (token === undefined || token === ')' || token === 'AND' || token === 'OR') {
      throw new Error(`Malformed license expression "${expression}"`);
    }
    return allowed.has(token);
  };
  const parseAnd = () => {
    let value = parseTerm();
    while (tokens[position] === 'AND') {
      position++;
      value = parseTerm() && value;
    }
    return value;
  };
  const parseOr = () => {
    let value = parseAnd();
    while (tokens[position] === 'OR') {
      position++;
      value = parseAnd() || value;
    }
    return value;
  };

  try {
    const value = parseOr();
    return position === tokens.length && value;
  } catch {
    return false;
  }
}

/** The license string npm recorded, normalised: object form to its `type`, absent to NONE. */
/** Byte-order comparison. Not localeCompare: CI and a laptop must sort identically. */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function licenseOf(entry) {
  const { license } = entry;
  if (typeof license === 'string' && license.trim().length > 0) return license.trim();
  if (license && typeof license === 'object' && typeof license.type === 'string') return license.type;
  return NO_LICENSE;
}

/**
 * Installed third-party packages from a lockfile v2/v3 `packages` map. Skips the root entry,
 * symlinked workspaces, and first-party `file:` packages (paths outside node_modules).
 *
 * That exclusion is deliberate twice over. For the license gate, our own code is not a
 * dependency whose license we are policing. For the inventory that feeds a notices screen it
 * matters more: `@feelingmindful/meditation-audio` and `meditation-popup` appear here as
 * `link: true` entries pointing at `packages/...` and `../becomingone/packages/...`, and
 * they are first-party proprietary modules. Listing them as third-party notices would
 * publish our own code to users under whatever their package.json happens to declare.
 */
function lockfileEntries(text) {
  const lock = JSON.parse(text);
  const { lockfileVersion, packages } = lock;
  // A v1 lockfile has only a nested `dependencies` tree; reading it as an empty `packages`
  // map would report a pass over nothing, so refuse it instead.
  // Anything newer than v3 is an unknown format, so refuse that too rather than guess.
  if (lockfileVersion !== 2 && lockfileVersion !== 3) {
    throw new Error(
      `unsupported lockfileVersion ${JSON.stringify(lockfileVersion)}; regenerate it with npm 7+ (lockfileVersion 2 or 3)`,
    );
  }
  if (!packages || typeof packages !== 'object' || Array.isArray(packages)) {
    throw new Error(`lockfileVersion ${lockfileVersion} but no \`packages\` map; the lockfile cannot be checked`);
  }
  return Object.entries(packages)
    .filter(([key, entry]) => key.includes('node_modules/') && !entry.link)
    .map(([key, entry]) => ({
      name: key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length),
      // The lockfile key, kept verbatim. `name` is ambiguous for a nested install: 157 entries
      // in apps/goodparts/package-lock.json sit at paths like
      // `node_modules/expo/node_modules/@expo/cli`, and resolving those by name alone finds the
      // TOP-LEVEL copy — a different version, whose license text would then be attached to the
      // nested entry, or no directory at all. Only the path locates the right one on disk.
      path: key,
      version: entry.version ?? '(unknown)',
      license: licenseOf(entry),
      dev: entry.dev === true,
      optional: entry.optional === true,
      devOptional: entry.devOptional === true,
      // npm's platform constraints. Present only when the package is restricted, and a package
      // so restricted is a HOST build artifact — only one variant is ever installed on a given
      // machine, so including them would make this file depend on who generated it.
      os: entry.os ?? null,
      cpu: entry.cpu ?? null,
    }));
}

/**
 * The gate's view: name, version, license and the strict `dev` flag, and nothing else. Kept as
 * a projection so that adding a field for the inventory cannot change what a violation looks
 * like in `--json` or in formatViolations.
 */
export function lockfilePackages(text) {
  return lockfileEntries(text).map(({ name, version, license, dev }) => ({ name, version, license, dev }));
}

export function matchingException(pkg, lockfile, exceptions = EXCEPTIONS) {
  return (
    exceptions.find(
      (exception) =>
        exception.name.test(pkg.name) && exception.license === pkg.license && exception.lockfiles.includes(lockfile),
    ) ?? null
  );
}

/** An exception without a lockfile scope would apply everywhere, so refuse it outright. */
function assertScoped(exceptions) {
  for (const { name, license, lockfiles } of exceptions) {
    if (!Array.isArray(lockfiles) || lockfiles.length === 0) {
      throw new Error(`exception ${name} (${license}) must list the lockfiles it covers`);
    }
  }
}

/**
 * Checks every lockfile. Returns the violations, and the exceptions nothing matched so a
 * removed dependency's exception can be deleted rather than lingering as a silent pass.
 */
export function checkLockfiles(lockfiles, { allowed = ALLOWED, exceptions = EXCEPTIONS } = {}) {
  assertScoped(exceptions);
  const violations = [];
  const used = new Set();
  for (const { label, text } of lockfiles) {
    let packages;
    try {
      packages = lockfilePackages(text);
    } catch (error) {
      throw new Error(`${label}: ${error.message}`);
    }
    for (const pkg of packages) {
      if (isAllowedExpression(pkg.license, allowed)) continue;
      const exception = matchingException(pkg, label, exceptions);
      if (exception) {
        used.add(exception);
        continue;
      }
      violations.push({ lockfile: label, ...pkg });
    }
  }
  const unusedExceptions = exceptions.filter((exception) => !used.has(exception));
  return { violations, unusedExceptions };
}

/**
 * Every installed third-party package, grouped by the lockfile it came from.
 *
 * Grouped rather than flattened because the surfaces ship separately: GoodParts, BecomingOne
 * and Shanks Awareness are three store binaries with three dependency sets, and each one's
 * notices screen must list its own. Flattening here would force the caller to re-separate.
 *
 * Ordering is stable and TOTAL, so a regenerated inventory diffs against the last one instead
 * of churning. A CI staleness gate depends on that (GOO-640), and `Object.entries` order does
 * not survive a lockfile being rewritten.
 *
 * npm's three reachability flags are emitted verbatim rather than collapsed into one, because
 * collapsing them would be wrong in both directions. `dev` means strictly inside the
 * devDependencies tree. `optional` means strictly inside the optionalDependencies tree.
 * `devOptional` means BOTH a dev dependency and an optional dependency of a non-dev
 * dependency — so it is neither cleanly dev nor cleanly runtime, and 173 of GoodParts' 1057
 * packages carry it. Folding devOptional into `dev` would drop packages a production install
 * can legitimately pull in; leaving it as `dev: false` implies a runtime dependency it may not
 * be. Which of these belong on a notices screen is the generator's decision to make
 * explicitly (GOO-639), not this function's to make silently.
 */
export function inventory(lockfiles) {
  // A TOTAL order over every emitted field. Name and version alone are not unique: semver@6.3.1
  // appears eleven times in apps/becomingone/package-lock.json, some entries `dev` and some not,
  // because npm hoists a separate copy under each dependent. A comparator returning 0 for those
  // would leave their relative order to `Object.entries`, so a lockfile rewrite could churn the
  // inventory even though two runs over the same file still compared equal.
  const order = (p) => [p.name, p.version, p.path, p.license, String(p.dev), String(p.optional), String(p.devOptional)];
  const byRecord = (a, b) => {
    const left = order(a);
    const right = order(b);
    for (let i = 0; i < left.length; i += 1) {
      const c = compare(left[i], right[i]);
      if (c !== 0) return c;
    }
    return 0;
  };
  return {
    lockfiles: [...lockfiles]
      .sort((a, b) => compare(a.label, b.label))
      .map(({ label, text }) => {
        let packages;
        try {
          packages = lockfileEntries(text);
        } catch (error) {
          throw new Error(`${label}: ${error.message}`);
        }
        return { lockfile: label, packages: packages.sort(byRecord) };
      }),
  };
}

/**
 * Renders an inventory. stdout carries only the JSON document, so it can be piped straight
 * into a generator. Exit code is 0 regardless of what the licenses are — see the note on
 * inventory mode at the top of this file.
 */
export function renderInventory(result) {
  return { stdout: `${JSON.stringify(result, null, 2)}\n`, stderr: '', exitCode: 0 };
}

/** Every tracked package-lock.json, from git so untracked checkouts under node_modules are ignored. */
export function trackedLockfiles(root) {
  const output = execFileSync('git', ['ls-files', '-z', '--', ':(glob)**/package-lock.json', 'package-lock.json'], {
    cwd: root,
    encoding: 'utf8',
  });
  return output
    .split('\0')
    .filter(Boolean)
    .sort()
    .map((label) => ({ label, text: readFileSync(path.join(root, label), 'utf8') }));
}

export function formatViolations(violations) {
  const lines = [`${violations.length} package(s) declare a license outside the allowlist:`];
  for (const v of violations) {
    lines.push(`  ${v.lockfile}: ${v.name}@${v.version} — ${v.license}${v.dev ? ' (dev)' : ''}`);
  }
  lines.push(
    'Replace the dependency, or, after review, add an exception with its reason to EXCEPTIONS in scripts/check-licenses.mjs.',
  );
  return lines.join('\n');
}

/**
 * Renders a check result. In --json mode stdout carries only the JSON document; notes about
 * stale exceptions live inside it (and on stderr), never appended to stdout.
 */
export function report({ lockfiles, violations, unusedExceptions }, { json = false } = {}) {
  const stdout = [];
  const stderr = [];
  const notes = unusedExceptions.map(
    ({ name, license }) => `note: exception ${name} (${license}) matched nothing and can be removed.`,
  );
  if (json) {
    const stale = unusedExceptions.map(({ name, license }) => ({ name: String(name), license }));
    stdout.push(JSON.stringify({ violations, unusedExceptions: stale }, null, 2));
    stderr.push(...notes);
  } else {
    stdout.push(...notes);
  }
  if (violations.length > 0) {
    stderr.push(formatViolations(violations));
  } else if (!json) {
    stdout.push(`Licenses OK across ${lockfiles.length} lockfiles: ${lockfiles.map((l) => l.label).join(', ')}.`);
  }
  const join = (lines) => (lines.length > 0 ? `${lines.join('\n')}\n` : '');
  return { stdout: join(stdout), stderr: join(stderr), exitCode: violations.length > 0 ? 1 : 0 };
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const lockfiles = trackedLockfiles(root);
  if (lockfiles.length === 0) {
    process.stderr.write('No tracked package-lock.json found; refusing to report a pass over nothing.\n');
    process.exit(1);
  }
  if (argv.includes('--inventory')) {
    let rendered;
    try {
      rendered = renderInventory(inventory(lockfiles));
    } catch (error) {
      process.stderr.write(`License inventory failed: ${error.message}\n`);
      process.exit(1);
    }
    process.stdout.write(rendered.stdout);
    process.exitCode = rendered.exitCode;
    return;
  }
  let result;
  try {
    result = checkLockfiles(lockfiles);
  } catch (error) {
    process.stderr.write(`License check failed: ${error.message}\n`);
    process.exit(1);
  }
  const { stdout, stderr, exitCode } = report({ lockfiles, ...result }, { json: argv.includes('--json') });
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  // exitCode rather than exit(), so a piped --json document is flushed in full.
  process.exitCode = exitCode;
}

// Same run-directly idiom as backend/scripts/check-*.mjs.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
