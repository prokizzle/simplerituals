#!/usr/bin/env node
// A local iOS store build that signs with the certificate EAS supplies (goodparts-5ftl).
//
// `eas build --local` imports EAS's distribution certificate into a temporary keychain, but
// configures the Xcode project with the generic CODE_SIGN_IDENTITY "iPhone Distribution". Xcode
// resolves that by certificate family across every keychain in the search list, and on a Mac whose
// login keychain holds other valid Apple Distribution certificates it picks one of those, which the
// EAS provisioning profile does not include ("Provisioning profile ... doesn't include signing
// certificate"). The same choice is made twice: at archive time (CODE_SIGN_IDENTITY) and at export
// time (the exportOptionsPlist's signingCertificate, which EAS leaves unset).
//
// This wrapper pins both to the exact certificate through fastlane gym's environment, which gym
// reads before the Gymfile EAS writes: GYM_XCARGS for the archive and GYM_EXPORT_OPTIONS, a plist
// carrying signingCertificate, for the export. gym fills the plist's provisioningProfiles from the
// project itself, so the profile UUID never has to be known here. Nothing in eas.json or
// package.json changes (both are fingerprint inputs) and no keychain is touched.
//
// usage (from the repo root; one build at a time, never alongside an EAS cloud build):
//   node scripts/eas-build-local-ios.mjs <app> [--profile production] [--identity "<common name or SHA-1>"]
//                                        [--method app-store|ad-hoc] [-- <extra eas build arguments>]
//
// EAS_CLI names the eas command to run (default `npx --yes eas-cli`, which never prompts to install;
// `eas` if a global install is preferred).
//
// Not an npm script ON PURPOSE: an app's package.json `scripts` is a fingerprint input.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The common name EAS prints at PREPARE_CREDENTIALS for your signing team. */
export const DEFAULT_IDENTITY = 'iPhone Distribution: Example Team (ABCDE12345)';
/** Export methods a distribution certificate signs for; a development build does not need this. */
export const STORE_METHODS = ['app-store', 'ad-hoc'];
const USAGE =
  'Usage: node scripts/eas-build-local-ios.mjs <app> [--profile production] [--identity "<common name or SHA-1>"] [--method app-store|ad-hoc] [-- <eas build args>]\n' +
  '  <app> is a directory name under apps/. --method shapes only the export options plist; it must match what the EAS profile provisions.';
/** A directory name under apps/, nothing that could leave it. */
const APP_NAME = /^[a-z0-9-]+$/;
/** A certificate common name or SHA-1: letters, digits, spaces and a few punctuation marks; no quotes, newlines or shell characters. */
const IDENTITY = /^[A-Za-z0-9 ():.,_-]+$/;

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The exportOptionsPlist gym merges the detected provisioningProfiles into. */
export function exportOptionsPlist({ identity, method }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>${escapeXml(method)}</string>
  <key>signingStyle</key>
  <string>manual</string>
  <key>signingCertificate</key>
  <string>${escapeXml(identity)}</string>
</dict>
</plist>
`;
}

/** The build's environment: the caller's, plus the two gym variables. */
export function buildEnv(base, { identity, plistPath }) {
  if (base.GYM_EXPORT_XCARGS) {
    throw new Error('GYM_EXPORT_XCARGS is set. It would replace the --keychain flag EAS writes into its Gymfile; unset it.');
  }
  const xcargs = `CODE_SIGN_IDENTITY="${identity}"`;
  if (base.GYM_XCARGS && base.GYM_XCARGS !== xcargs) {
    throw new Error(`GYM_XCARGS is already set to ${base.GYM_XCARGS}. Unset it, or pass the identity with --identity.`);
  }
  if (base.GYM_EXPORT_OPTIONS && base.GYM_EXPORT_OPTIONS !== plistPath) {
    throw new Error(`GYM_EXPORT_OPTIONS is already set to ${base.GYM_EXPORT_OPTIONS}. Unset it; this script writes its own export options.`);
  }
  return { ...base, GYM_XCARGS: xcargs, GYM_EXPORT_OPTIONS: plistPath };
}

export function parseArgs(argv) {
  const [app, ...rest] = argv;
  if (!app || app.startsWith('-')) throw new Error(USAGE);
  const options = { app, profile: 'production', identity: DEFAULT_IDENTITY, method: 'app-store', easArgs: [] };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--') {
      options.easArgs = rest.slice(i + 1);
      break;
    }
    const value = rest[i + 1];
    if (!['--profile', '--identity', '--method'].includes(arg) || value === undefined) throw new Error(USAGE);
    options[arg.slice(2)] = value;
    i += 1;
  }
  if (!APP_NAME.test(options.app)) throw new Error(`<app> must be a directory name under apps/ (got ${JSON.stringify(options.app)}). ${USAGE}`);
  if (!IDENTITY.test(options.identity)) {
    throw new Error(`--identity must be a certificate common name or SHA-1 without quotes, newlines or shell characters (got ${JSON.stringify(options.identity)}).`);
  }
  if (!STORE_METHODS.includes(options.method)) {
    throw new Error(`--method must be one of ${STORE_METHODS.join(', ')}: a development build does not go through this script.`);
  }
  return options;
}

/** The eas command: EAS_CLI split on spaces, or non-interactive npx. */
export function easCommand(env) {
  const [command, ...prefix] = (env.EAS_CLI || 'npx --yes eas-cli').split(' ').filter(Boolean);
  return { command, prefix };
}

/** Runs the build in apps/<app> and returns its exit status. */
export function runLocalBuild(options, { root = resolve(import.meta.dirname, '..'), spawn = spawnSync, env: baseEnv = process.env } = {}) {
  const appDir = resolve(root, 'apps', options.app);
  if (!existsSync(join(appDir, 'eas.json'))) throw new Error(`${appDir} has no eas.json`);
  const dir = mkdtempSync(join(tmpdir(), 'eas-build-local-ios-'));
  const plistPath = join(dir, 'export-options.plist');
  try {
    writeFileSync(plistPath, exportOptionsPlist(options));
    const env = buildEnv(baseEnv, { identity: options.identity, plistPath });
    const { command, prefix } = easCommand(baseEnv);
    const args = [...prefix, 'build', '--local', '--platform', 'ios', '--profile', options.profile, ...options.easArgs];
    console.error(`Signing as "${options.identity}" (archive and export), method ${options.method}, in ${appDir}`);
    const result = spawn(command, args, { cwd: appDir, stdio: 'inherit', env });
    if (result.error) throw result.error;
    return result.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The message of an Error, or the string form of whatever else was thrown. */
export function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = runLocalBuild(parseArgs(process.argv.slice(2)));
  } catch (error) {
    console.error(describeError(error));
    process.exitCode = 1;
  }
}
