import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { assessFingerprint, checkApp, loadConfigSources, PLATFORMS, parseFloors } from "./check-fingerprint.mjs";

const NOTICES = "bundled-license-notices";
const GRADLE = "../../scripts/mobile-notices.gradle";

function fingerprint(count, extra = []) {
  const sources = [...extra, ...Array.from({ length: count - extra.length }, (_, i) => ({ type: "file", filePath: `f${i}` }))];
  return { hash: "a".repeat(40), sources };
}

const FULL = [
  { type: "contents", id: NOTICES },
  { type: "file", filePath: GRADLE },
];

function withApp(config, body) {
  const dir = mkdtempSync(join(tmpdir(), "fp6kx-"));
  try {
    writeFileSync(join(dir, "package.json"), "{}");
    if (config !== null) writeFileSync(join(dir, "fingerprint.config.cjs"), config);
    return body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("assessFingerprint", () => {
  it("trusts a fingerprint with every declared source and enough of them", () => {
    assert.deepEqual(assessFingerprint({ fingerprint: fingerprint(226, FULL), declaredSources: [NOTICES, GRADLE], floor: 203 }), []);
  });

  it("refuses GoodParts' silent fallback: 76 sources, notices gone", () => {
    const problems = assessFingerprint({ fingerprint: fingerprint(76), declaredSources: [NOTICES, GRADLE], floor: 203 });
    assert.equal(problems.length, 3);
    assert.match(problems[0], /extra source "bundled-license-notices" .* is missing/);
    assert.match(problems[2], /76 sources is below this app's floor of 203/);
  });

  it("refuses a missing declared source even above the floor (BecomingOne's fallback loses only two)", () => {
    const problems = assessFingerprint({ fingerprint: fingerprint(175), declaredSources: [NOTICES, GRADLE], floor: 159 });
    assert.equal(problems.length, 2);
  });

  it("refuses an output with no hash or sources", () => {
    assert.deepEqual(assessFingerprint({ fingerprint: {}, declaredSources: [], floor: 1 }), ["the fingerprint output has no hash or sources"]);
    assert.equal(assessFingerprint({ fingerprint: { sources: [] }, declaredSources: [], floor: 1 }).length, 1);
  });

  it("needs no extra sources for an app without a config", () => {
    assert.deepEqual(assessFingerprint({ fingerprint: fingerprint(102), declaredSources: [], floor: 91 }), []);
  });
});

describe("loadConfigSources", () => {
  it("reports a config that throws, which Expo itself would swallow", () => {
    withApp('throw new Error("Missing license text: synthetic-pkg@1.0.0");', (dir) => {
      const result = loadConfigSources(dir);
      assert.match(result.error, /fingerprint\.config\.cjs throws: .*Missing license text: synthetic-pkg@1\.0\.0/);
    });
  });

  it("returns the declared extra source ids of a config that loads", () => {
    const config = `module.exports = { extraSources: [{ type: 'contents', id: '${NOTICES}' }, { type: 'file', filePath: '${GRADLE}' }] };`;
    withApp(config, (dir) => assert.deepEqual(loadConfigSources(dir), { sources: [NOTICES, GRADLE] }));
  });

  it("declares nothing for an app with no config", () => {
    withApp(null, (dir) => assert.deepEqual(loadConfigSources(dir), { sources: [] }));
  });

  it("reports a probe whose output is unreadable", () => {
    withApp("module.exports = {};", (dir) => {
      const result = loadConfigSources(dir, () => ({ status: 0, stdout: "not json" }));
      assert.match(result.error, /could not be read/);
    });
  });
});

describe("the CLI", () => {
  const cli = new URL("./check-fingerprint.mjs", import.meta.url).pathname;

  it("exits 1 and names the problem for an unknown app", () => {
    const child = spawnSync(process.execPath, [cli, "no-such-app", "--config-only"], { encoding: "utf8" });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /unknown app: no-such-app/);
    assert.match(child.stderr, /FINGERPRINT NOT TRUSTED \[no-such-app\]/);
  });

  it("still runs, and fails, when invoked through a symlinked path", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp6kx-link-"));
    try {
      const link = join(dir, "check-fingerprint.mjs");
      symlinkSync(cli, link);
      const child = spawnSync(process.execPath, [link, "no-such-app", "--config-only"], { encoding: "utf8" });
      assert.equal(child.status, 1);
      assert.match(child.stderr, /unknown app: no-such-app/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects a bad platform", () => {
    const child = spawnSync(process.execPath, [cli, "goodparts", "--platform", "web"], { encoding: "utf8" });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /usage:/);
  });
});

describe("scripts/fingerprint-floors.json", () => {
  const floors = parseFloors(readFileSync(new URL("./fingerprint-floors.json", import.meta.url), "utf8"));

  it("has a floor for every app with a fingerprint runtime, on both platforms", () => {
    assert.deepEqual(Object.keys(floors).sort(), ["becomingone", "goodparts", "roster", "shanks-awareness", "simplerituals"]);
  });

  it("puts every floor below its measurement and GoodParts' above its silent fallback", () => {
    for (const [app, byPlatform] of Object.entries(floors)) {
      for (const platform of PLATFORMS) assert.ok(byPlatform[platform].floor < byPlatform[platform].measured, `${app} ${platform}`);
    }
    assert.ok(floors.goodparts.ios.floor > 76 && floors.goodparts.android.floor > 43);
  });

  it("rejects a floor that is not a positive integer", () => {
    assert.throws(() => parseFloors('{"apps":{"x":{"ios":{"floor":0},"android":{"floor":1}}}}'), /x\.ios\.floor/);
  });
});

describe("checkApp", () => {
  const FLOORS = { app: { ios: { floor: 10 }, android: { floor: 10 } } };

  /** A repo root holding apps/app with a config, and a fake runner for the probe and the CLI. */
  function harness({ probe = { status: 0, stdout: JSON.stringify([NOTICES]) }, byPlatform = {} } = {}) {
    const root = mkdtempSync(join(tmpdir(), "fp6kx-root-"));
    const appDir = join(root, "apps", "app");
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "package.json"), "{}");
    writeFileSync(join(appDir, "fingerprint.config.cjs"), "module.exports = {};");
    const generated = [];
    const run = (_command, args) => {
      if (args[0] === "-e") return probe;
      const platform = args[args.indexOf("--platform") + 1];
      generated.push(platform);
      const output = byPlatform[platform] ?? fingerprint(12, [{ type: "contents", id: NOTICES }]);
      return { status: 0, stdout: JSON.stringify(output) };
    };
    const cleanup = () => rmSync(root, { recursive: true, force: true });
    return { root, run, generated, cleanup };
  }

  it("measures nothing when the config throws", () => {
    const h = harness({ probe: { status: 1, stderr: "Error: Missing license text: synthetic-pkg@1.0.0" } });
    try {
      const result = checkApp("app", { floors: FLOORS, run: h.run, root: h.root });
      assert.equal(result.ok, false);
      assert.match(result.lines[0], /throws: Error: Missing license text/);
      assert.deepEqual(h.generated, []);
    } finally {
      h.cleanup();
    }
  });

  it("measures both platforms by default and trusts complete ones", () => {
    const h = harness();
    try {
      const result = checkApp("app", { floors: FLOORS, run: h.run, root: h.root });
      assert.equal(result.ok, true);
      assert.deepEqual(h.generated, ["ios", "android"]);
    } finally {
      h.cleanup();
    }
  });

  it("fails when one platform is below its floor, though the other passes", () => {
    const h = harness({ byPlatform: { android: fingerprint(5, [{ type: "contents", id: NOTICES }]) } });
    try {
      const result = checkApp("app", { floors: FLOORS, run: h.run, root: h.root });
      assert.equal(result.ok, false);
      assert.ok(result.lines.some((line) => /FAIL 5 sources is below this app's floor of 10/.test(line)));
    } finally {
      h.cleanup();
    }
  });

  it("fails when one platform is missing a declared source, whichever it is", () => {
    const h = harness({ byPlatform: { ios: fingerprint(12) } });
    try {
      const result = checkApp("app", { floors: FLOORS, run: h.run, root: h.root });
      assert.equal(result.ok, false);
      assert.ok(result.lines.some((line) => /FAIL extra source "bundled-license-notices"/.test(line)));
    } finally {
      h.cleanup();
    }
  });

  it("reports malformed generator output instead of throwing", () => {
    const h = harness({ byPlatform: { android: { hash: "b".repeat(40) } } });
    try {
      const result = checkApp("app", { floors: FLOORS, run: h.run, root: h.root });
      assert.equal(result.ok, false);
      assert.ok(result.lines.includes(`app android: ${"b".repeat(40)} (no sources)`));
      assert.ok(result.lines.includes("  FAIL the fingerprint output has no hash or sources"));
    } finally {
      h.cleanup();
    }
  });

  it("fails for an app with no floor", () => {
    const h = harness();
    try {
      const result = checkApp("app", { floors: {}, run: h.run, root: h.root });
      assert.equal(result.ok, false);
      assert.match(result.lines[0], /no floor/);
    } finally {
      h.cleanup();
    }
  });
});
