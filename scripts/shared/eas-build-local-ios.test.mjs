import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_IDENTITY, buildEnv, describeError, easCommand, exportOptionsPlist, parseArgs, runLocalBuild } from './eas-build-local-ios.mjs';

// goodparts-5ftl: a local store build must sign with the certificate EAS supplies, in both the
// archive and the export step, without touching the keychain or any fingerprint input.
test('the export options name the certificate and leave the profile map to gym', () => {
  const plist = exportOptionsPlist({ identity: 'iPhone Distribution: Example (TEAM123456)', method: 'app-store' });
  assert.match(plist, /<key>signingCertificate<\/key>\s*<string>iPhone Distribution: Example \(TEAM123456\)<\/string>/);
  assert.match(plist, /<key>signingStyle<\/key>\s*<string>manual<\/string>/);
  assert.match(plist, /<key>method<\/key>\s*<string>app-store<\/string>/);
  assert.doesNotMatch(plist, /provisioningProfiles/);
});

test('the export options escape XML in the identity', () => {
  const plist = exportOptionsPlist({ identity: 'A & B <C>', method: 'app-store' });
  assert.match(plist, /<string>A &amp; B &lt;C&gt;<\/string>/);
});

test('the environment forces the identity on the archive and names the plist for the export', () => {
  const env = buildEnv({ HOME: '/h', PATH: '/bin' }, { identity: DEFAULT_IDENTITY, plistPath: '/tmp/x.plist' });
  assert.equal(env.GYM_XCARGS, `CODE_SIGN_IDENTITY="${DEFAULT_IDENTITY}"`);
  assert.equal(env.GYM_EXPORT_OPTIONS, '/tmp/x.plist');
  assert.equal(env.HOME, '/h');
  assert.equal(env.PATH, '/bin');
});

test('the environment refuses to override the export xcargs that carry the EAS keychain', () => {
  assert.throws(
    () => buildEnv({ GYM_EXPORT_XCARGS: 'X=1' }, { identity: DEFAULT_IDENTITY, plistPath: '/tmp/x.plist' }),
    /GYM_EXPORT_XCARGS/,
  );
});

test('the environment refuses a pre-set identity that disagrees with the one requested', () => {
  assert.throws(
    () => buildEnv({ GYM_XCARGS: 'CODE_SIGN_IDENTITY="other"' }, { identity: DEFAULT_IDENTITY, plistPath: '/tmp/x.plist' }),
    /GYM_XCARGS/,
  );
});

test('the environment refuses a pre-set export options path that is not its own', () => {
  assert.throws(
    () => buildEnv({ GYM_EXPORT_OPTIONS: '/elsewhere.plist' }, { identity: DEFAULT_IDENTITY, plistPath: '/tmp/x.plist' }),
    /GYM_EXPORT_OPTIONS/,
  );
});

test('the command line reports a thrown non-Error value instead of printing undefined', () => {
  assert.equal(describeError(new Error('boom')), 'boom');
  assert.equal(describeError('plain string'), 'plain string');
  assert.equal(describeError({ code: 7 }), '[object Object]');
});

test('arguments default the profile and pass the rest to eas', () => {
  assert.deepEqual(parseArgs([]), {
    profile: 'production', identity: DEFAULT_IDENTITY, method: 'app-store', easArgs: [],
  });
  assert.deepEqual(
    parseArgs(['--profile', 'production', '--identity', 'X', '--method', 'ad-hoc', '--', '--non-interactive']),
    { profile: 'production', identity: 'X', method: 'ad-hoc', easArgs: ['--non-interactive'] },
  );
});

test('arguments refuse a positional argument, an unknown flag and a non-store method', () => {
  assert.throws(() => parseArgs(['simplerituals']), /Usage/);
  assert.throws(() => parseArgs(['--platform', 'android']), /Usage/);
  assert.throws(() => parseArgs(['--profile']), /Usage/);
  assert.throws(() => parseArgs(['--method', 'development']), /method/);
});

test('arguments refuse an identity that could break the quoted xcargs', () => {
  assert.throws(() => parseArgs(['--identity', 'A "B"']), /identity/);
  assert.throws(() => parseArgs(['--identity', 'A\nB']), /identity/);
  assert.throws(() => parseArgs(['--identity', 'A $B']), /identity/);
  assert.throws(() => parseArgs(['--identity', '']), /identity/);
  assert.equal(parseArgs(['--identity', '59F9E8EC5A24A11041D1377779ABD998B5A0891B']).identity, '59F9E8EC5A24A11041D1377779ABD998B5A0891B');
  assert.equal(parseArgs(['--identity', DEFAULT_IDENTITY]).identity, DEFAULT_IDENTITY);
});

test('the usage text says --method shapes only the export', () => {
  assert.throws(() => parseArgs(['--bogus', 'x']), /--method .*export/);
});

test('the command line prints usage and exits non-zero on a bad argument', () => {
  const script = new URL('./eas-build-local-ios.mjs', import.meta.url).pathname;
  const bad = spawnSync(process.execPath, [script, '--bogus']);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr.toString(), /Usage/);
});

test('the eas command is non-interactive npx by default and EAS_CLI overrides it', () => {
  assert.deepEqual(easCommand({}), { command: 'npx', prefix: ['--yes', 'eas-cli'] });
  assert.deepEqual(easCommand({ EAS_CLI: 'eas' }), { command: 'eas', prefix: [] });
  assert.deepEqual(easCommand({ EAS_CLI: 'npx --no-install eas-cli' }), { command: 'npx', prefix: ['--no-install', 'eas-cli'] });
});

test('a build runs eas at the repo root with the gym environment and returns its status', () => {
  const root = mkdtempSync(join(tmpdir(), 'eas-build-local-ios-'));
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 7 };
  };
  try {
    writeFileSync(join(root, 'eas.json'), '{}');
    const options = parseArgs(['--', '--non-interactive']);
    const status = runLocalBuild(options, { root, spawn, env: { PATH: '/bin', EAS_CLI: 'eas' } });
    assert.equal(status, 7);
    assert.equal(calls.length, 1);
    const [{ command, args, options: spawnOptions }] = calls;
    assert.equal(command, 'eas');
    assert.deepEqual(args, ['build', '--local', '--platform', 'ios', '--profile', 'production', '--non-interactive']);
    assert.equal(spawnOptions.cwd, root);
    assert.equal(spawnOptions.stdio, 'inherit');
    assert.equal(spawnOptions.env.PATH, '/bin');
    assert.equal(spawnOptions.env.GYM_XCARGS, `CODE_SIGN_IDENTITY="${DEFAULT_IDENTITY}"`);
    assert.match(spawnOptions.env.GYM_EXPORT_OPTIONS, /export-options\.plist$/);
    rmSync(join(root, 'eas.json'));
    assert.throws(() => runLocalBuild(parseArgs([]), { root, spawn, env: {} }), /has no eas\.json/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a build whose process never started fails instead of returning a status', () => {
  const root = mkdtempSync(join(tmpdir(), 'eas-build-local-ios-'));
  try {
    writeFileSync(join(root, 'eas.json'), '{}');
    const spawn = () => ({ status: null, error: new Error('spawn eas ENOENT') });
    assert.throws(() => runLocalBuild(parseArgs([]), { root, spawn, env: {} }), /ENOENT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
