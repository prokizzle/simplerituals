/** Build-time attribution for the three native apps. No network is needed at prebuild. */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inventory } from './check-licenses.mjs';
import { buildNotices, shipsToUsers } from './generate-notices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

export function nativeEntries(data) {
  const text = (id) => {
    if (!data.texts[id]) throw new Error(`Missing license text: ${id}`);
    return data.texts[id];
  };
  return data.packages.map((p) => ({
    name: p.name,
    version: p.version,
    body: [text(p.text), ...(p.notice ? [`NOTICE\n${p.notice}`] : []),
      ...p.vendored.map((v) => `${v.path}\n${text(v.text)}`)].join('\n\n'),
  }));
}

/**
 * Fails on a shipped lock entry that is optional-only: `optional` without `dev`, and no os/cpu.
 * The EAS builder does not install those, while a local npm and Docker do, so buildNotices
 * would drop the package on EAS only. The notices hash then differs, the runtime version with
 * it, and the build stops at "Configure expo-updates" (@pkgjs/parseargs, GOO-466). Tooling
 * goes under notBundled with a reason; a package that ships needs a dependency fix instead.
 */
export function assertNoOptionalOnly(packages, notBundled, label) {
  const split = packages
    .filter((p) => p.path.startsWith('node_modules/') && p.optional && shipsToUsers(p))
    .map((p) => `${p.name}@${p.version}`)
    .filter((key) => !notBundled.has(key));
  if (split.length) {
    throw new Error(`${label}: optional-only lock entries EAS does not install, so the notices (and the runtime version) differ there: ${[...new Set(split)].join(', ')}. List tooling under notBundled in scripts/mobile-license-sources.json; fix the dependency for a package that ships.`);
  }
}

export function collectMobileNotices(appRoot) {
  const label = path.relative(root, path.join(appRoot, 'package-lock.json'));
  const [surface] = inventory([{ label, text: readFileSync(path.join(appRoot, 'package-lock.json'), 'utf8') }]).lockfiles;
  const supplemental = read('scripts/mobile-license-sources.json');
  const licences = { ...read('scripts/licence-text-sweep.json').texts, ...Object.fromEntries(Object.entries(supplemental.packages).map(([key, value]) => [key, { ...value, text: supplemental.texts[value.text] }])) };
  const excluded = new Set(Object.keys(supplemental.notBundled));
  assertNoOptionalOnly(surface.packages, excluded, label);
  // Nested lockfile records in linked first-party packages describe their standalone dev
  // installs. Metro resolves their runtime imports from this app's node_modules instead.
  const packages = surface.packages.filter((p) => p.path.startsWith('node_modules/') && !excluded.has(`${p.name}@${p.version}`));
  const data = buildNotices(packages, appRoot, read('scripts/apache-notice-sweep.json').notices, licences);
  if (data.withoutText.length) throw new Error(`Missing license text: ${data.withoutText.map((p) => `${p.name}@${p.version}`).join(', ')}`);
  const fonts = readdirSync(path.join(appRoot, 'assets/fonts')).filter((name) => /\.(ttf|otf)$/i.test(name));
  for (const file of fonts) {
    const hash = createHash('sha256').update(readFileSync(path.join(appRoot, 'assets/fonts', file))).digest('hex');
    if (supplemental.fonts[file.split('-')[0]]?.files[file] !== hash) {
      throw new Error(`Font changed: recheck copyright/license for ${file}`);
    }
  }
  const families = new Set(fonts.map((name) => name.split('-')[0]));
  const fontEntries = [...families].sort().map((name) => {
    const font = supplemental.fonts[name];
    if (!font?.text) throw new Error(`Missing font license: ${name}`);
    return { name: `${name} (font)`, version: '', body: font.text };
  });
  return [...nativeEntries(data), ...fontEntries];
}

export function assertBundleCoverage(sources, entries, firstParty) {
  const included = new Set(entries.map((p) => p.name));
  for (const source of sources) {
    const relative = source.replaceAll('\\', '/').split('node_modules/').at(-1);
    if (relative === source.replaceAll('\\', '/')) continue;
    const parts = relative.split('/');
    const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
    if (!included.has(name) && !firstParty.has(name)) throw new Error(`Bundled package has no notice: ${name} (${source})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const appRoot = path.resolve(process.argv[2]);
  const entries = collectMobileNotices(appRoot);
  if (process.argv[3]) {
    const lock = JSON.parse(readFileSync(path.join(appRoot, 'package-lock.json'), 'utf8'));
    const firstParty = new Set(Object.entries(lock.packages)
      .filter(([, p]) => p.link && [
        'packages/meditation-audio', 'packages/meditation-popup',
        '../becomingone/packages/meditation-audio', '../becomingone/packages/meditation-popup', '../becomingone',
      ].includes(p.resolved))
      .map(([name]) => name.replace(/^node_modules\//, '')));
    for (const platform of ['ios', 'android']) {
      const dir = path.join(process.argv[3], '_expo/static/js', platform);
      const maps = readdirSync(dir).filter((name) => name.endsWith('.map'));
      if (!maps.length) throw new Error(`No ${platform} source map; export with --source-maps`);
      for (const name of maps) assertBundleCoverage(JSON.parse(readFileSync(path.join(dir, name), 'utf8')).sources, entries, firstParty);
    }
  }
  process.stdout.write(`${entries.length} complete npm and font notices; native libraries are collected at build time.\n`);
}
