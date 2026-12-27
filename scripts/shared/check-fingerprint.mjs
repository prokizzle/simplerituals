#!/usr/bin/env node
// goodparts-6kx: measure an app's Expo fingerprint, and refuse a measurement that cannot be trusted.
//
// `npx expo-updates fingerprint:generate` does not fail when fingerprint.config.cjs throws.
// @expo/fingerprint's loadConfigAsync catches the error and carries on with an empty config, so
// the command exits 0 and prints a hash without the config's extra sources. On GoodParts that
// was 77 iOS / 44 Android sources instead of 226 / 181, with bundled-license-notices gone
// (Dependabot #1236, 2026-10-31). EAS build and update load the config the same way, so a
// runtime computed while the config throws silently drops those inputs.
//
// This script fails loudly instead, in three ways:
//   1. The config is loaded in a child process first; if it throws, nothing is measured.
//   2. Every extra source the config declares must appear in the fingerprint.
//   3. The source count must be at least the app's floor for that platform, recorded in
//      scripts/shared/fingerprint-floors.json. A missing install shrinks the list too (the autolinking
//      sourcers swallow their own failures), and so does a config that silently stops loading.
//
// usage (from the repo root, after `npm ci`; the repo root is the app, and <app> names its entry
// in the floors file):
//   node scripts/shared/check-fingerprint.mjs <app> [--platform ios|android]   (default: both)
//   node scripts/shared/check-fingerprint.mjs <app> --config-only              (step 1 alone)
//
// Not an npm script ON PURPOSE: an app's package.json `scripts` is a fingerprint input.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CONFIG_FILE = "fingerprint.config.cjs";
export const PLATFORMS = ["ios", "android"];

// Prints the ids of the config's extra sources. Runs in the app directory, as Expo would load it.
const CONFIG_PROBE = `const c = require(${JSON.stringify(`./${CONFIG_FILE}`)});
process.stdout.write(JSON.stringify((c.extraSources ?? []).map((s) => s.id ?? s.filePath ?? s.filePaths)));`;

/** The floors file, validated: each app maps each platform to a positive integer floor. */
export function parseFloors(text) {
  const floors = JSON.parse(text);
  for (const [app, byPlatform] of Object.entries(floors.apps ?? {})) {
    for (const platform of PLATFORMS) {
      const floor = byPlatform?.[platform]?.floor;
      if (!Number.isInteger(floor) || floor <= 0) throw new Error(`fingerprint floors: ${app}.${platform}.floor must be a positive integer`);
    }
  }
  return floors.apps ?? {};
}

/**
 * What is wrong with a fingerprint, as a list of messages; empty when it can be trusted.
 * `declaredSources` are the extra source ids the config declares; `floor` is the minimum count.
 */
export function assessFingerprint({ fingerprint, declaredSources, floor }) {
  const sources = Array.isArray(fingerprint?.sources) ? fingerprint.sources : null;
  if (!sources || typeof fingerprint.hash !== "string") return ["the fingerprint output has no hash or sources"];
  const problems = [];
  const present = new Set(sources.flatMap((s) => [s.id, s.filePath].filter(Boolean)));
  for (const id of declaredSources) {
    if (!present.has(id)) problems.push(`extra source "${id}" from ${CONFIG_FILE} is missing from the fingerprint`);
  }
  if (sources.length < floor) {
    problems.push(`${sources.length} sources is below this app's floor of ${floor}: an uninstalled tree or an unloaded config`);
  }
  return problems;
}

/** The config's extra source ids, or the error it threw. An app with no config declares none. */
export function loadConfigSources(appDir, run = spawnSync) {
  if (!existsSync(join(appDir, CONFIG_FILE))) return { sources: [] };
  const child = run(process.execPath, ["-e", CONFIG_PROBE], { cwd: appDir, encoding: "utf8" });
  if (child.status !== 0) {
    const lines = (child.stderr || child.error?.message || "").trim().split("\n");
    const reason = lines.find((line) => /^\w*Error\b.*:/.test(line.trim())) ?? lines.find((line) => /error/i.test(line));
    return { error: `${CONFIG_FILE} throws: ${reason ?? `exit ${child.status}`}` };
  }
  try {
    const ids = JSON.parse(child.stdout);
    return { sources: ids.filter((id) => typeof id === "string") };
  } catch {
    return { error: `${CONFIG_FILE} loaded but its extra sources could not be read` };
  }
}

function generate(appDir, platform, run = spawnSync) {
  const child = run("npx", ["--no-install", "expo-updates", "fingerprint:generate", "--platform", platform], {
    cwd: appDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (child.status !== 0) throw new Error(`fingerprint:generate --platform ${platform} failed: ${(child.stderr || "").trim()}`);
  return JSON.parse(child.stdout);
}

/**
 * Measure the app at `root` on each platform, against the floors entry named `app`.
 * Returns {ok, lines}; never exits.
 */
export function checkApp(app, { platforms = PLATFORMS, configOnly = false, floors, run = spawnSync, root = ROOT } = {}) {
  const appDir = root;
  if (!existsSync(join(appDir, "package.json"))) return { ok: false, lines: [`no package.json at ${appDir}`] };
  if (!floors?.[app]) return { ok: false, lines: [`unknown app: ${app} (no floor in scripts/shared/fingerprint-floors.json)`] };
  const config = loadConfigSources(appDir, run);
  if (config.error) return { ok: false, lines: [`${app}: ${config.error}`] };
  if (configOnly) {
    const line = existsSync(join(appDir, CONFIG_FILE)) ? `${CONFIG_FILE} loads (${config.sources.length} extra sources)` : `no ${CONFIG_FILE}`;
    return { ok: true, lines: [`${app}: ${line}`] };
  }
  const appFloors = floors[app];
  const lines = [];
  let ok = true;
  for (const platform of platforms) {
    const fingerprint = generate(appDir, platform, run);
    const problems = assessFingerprint({ fingerprint, declaredSources: config.sources, floor: appFloors[platform].floor });
    ok &&= problems.length === 0;
    const count = Array.isArray(fingerprint?.sources) ? fingerprint.sources.length : "no";
    lines.push(`${app} ${platform}: ${fingerprint?.hash ?? "no hash"} (${count} sources)`);
    for (const problem of problems) lines.push(`  FAIL ${problem}`);
  }
  return { ok, lines };
}

function parseArgs(argv) {
  const [app, ...rest] = argv;
  const flag = rest.indexOf("--platform");
  const platform = flag >= 0 ? rest[flag + 1] : null;
  if (!app || app.startsWith("--") || (flag >= 0 && !PLATFORMS.includes(platform))) {
    throw new Error("usage: node scripts/shared/check-fingerprint.mjs <app> [--platform ios|android] [--config-only]");
  }
  return { app, platforms: platform ? [platform] : PLATFORMS, configOnly: rest.includes("--config-only") };
}

// realpath both sides: import.meta.url is symlink-resolved and argv[1] is not, so a run through a
// symlinked path would otherwise skip the check and exit 0.
const invokedPath = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : null;
if (invokedPath && invokedPath === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { app, platforms, configOnly } = parseArgs(process.argv.slice(2));
    const floors = parseFloors(readFileSync(join(ROOT, "scripts", "shared", "fingerprint-floors.json"), "utf8"));
    const { ok, lines } = checkApp(app, { platforms, configOnly, floors });
    for (const line of lines) (ok ? console.log : console.error)(line);
    if (!ok) {
      console.error(`FINGERPRINT NOT TRUSTED [${app}]: do not compare or publish against this hash.`);
      process.exit(1);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
