/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * The wiring that keeps content out of Sentry (SIM-237).
 *
 * The scrubber and the sample rates are pure and tested beside this file, but they only take
 * effect where `Sentry.init` reads them, in App.tsx, which is outside the coverage gate. Asserted
 * statically, as GoodParts and BecomingOne do, rather than by importing the app root.
 */
const LAYOUT = path.join(__dirname, '../../App.tsx');
const SENTRY_SERVICE = path.join(__dirname, 'sentry.ts');

/** Every `Sentry.<call>(` under src outside tests and this folder, as `file:call`. */
function sentryCallSites(root: string, dir = ''): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return relative === 'observability' ? [] : sentryCallSites(root, relative);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    const source = readFileSync(path.join(root, relative), 'utf8');
    return [...source.matchAll(/\bSentry\.(\w+)\(/g)].map((match) => `${relative}:${match[1]}`);
  });
}

/**
 * Every import or require of a `@sentry/` package in a source, as `<what> from <package>`. Catches
 * a named import (`{ captureMessage }`) or an aliased namespace that `Sentry.x(` would miss.
 */
function sentryImports(source: string): string[] {
  const imports = [...source.matchAll(/\bimport\s+([^;]*?)\s+from\s+['"](@sentry\/[^'"]+)['"]/g)].map(
    (match) => `${(match[1] as string).replace(/\s+/g, ' ')} from ${match[2]}`,
  );
  const requires = [...source.matchAll(/\brequire\(\s*['"](@sentry\/[^'"]+)['"]\s*\)/g)].map(
    (match) => `require ${match[1]}`,
  );
  return [...imports, ...requires];
}

/** `sentryImports` of every source under src outside tests and observability/, as `file:import`. */
function sentryImportSites(root: string, dir = ''): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return relative === 'observability' ? [] : sentryImportSites(root, relative);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return sentryImports(readFileSync(path.join(root, relative), 'utf8')).map((found) => `${relative}:${found}`);
  });
}

/** The options object passed to `Sentry.init`, so an assertion cannot match an import list. */
function initOptions(source: string): string {
  const start = source.indexOf('Sentry.init({');
  const end = source.indexOf('\n  });', start);
  return start < 0 || end < 0 ? '' : source.slice(start, end);
}

describe('Sentry privacy wiring', () => {
  const layout = readFileSync(LAYOUT, 'utf8');
  const init = initOptions(layout);
  const service = readFileSync(SENTRY_SERVICE, 'utf8');

  it('scrubs every event through beforeSendEvent', () => {
    expect(init).toMatch(/beforeSend\(event\) \{\s*return beforeSendEvent\(event\);/);
  });

  it('scrubs every transaction through beforeSendTransactionEvent', () => {
    expect(init).toMatch(/beforeSendTransaction\(event\) \{\s*return beforeSendTransactionEvent\(event\);/);
  });

  it('enables structured logs only with the strict beforeSendLog filter', () => {
    expect(init).toContain('enableLogs: true');
    expect(init).toMatch(/^\s*beforeSendLog,$/m);
  });

  it('scrubs breadcrumbs through the service beforeBreadcrumb', () => {
    expect(init).toMatch(/^\s*beforeBreadcrumb,$/m);
  });

  it('builds its integrations through buildSentryIntegrations', () => {
    expect(init).toContain('integrations: (defaults) => buildSentryIntegrations(defaults),');
  });

  it('takes its sample rates from SENTRY_SAMPLE_RATES and sets none of its own', () => {
    expect(init).toContain('...SENTRY_SAMPLE_RATES,');
    expect(layout).not.toMatch(/(traces|profiles|replaysSession|replaysOnError)SampleRate:/);
    expect(layout).not.toContain('_experiments');
  });

  it('registers no session replay integration, and filters out the SDK default one', () => {
    expect(layout).not.toContain('mobileReplayIntegration(');
    expect(service).not.toContain('mobileReplayIntegration(');
    expect(service).toMatch(/REMOVED_DEFAULT_INTEGRATIONS[^\n]*'MobileReplay'/);
  });

  it('never attaches screenshots or the view hierarchy, and sends no default PII', () => {
    expect(init).toContain('attachScreenshot: false');
    expect(init).toContain('attachViewHierarchy: false');
    expect(init).toContain('sendDefaultPii: false');
  });

  it('initialises Sentry exactly once', () => {
    expect(layout.match(/Sentry\.init\(/g)).toHaveLength(1);
  });

  it('is the only module that initialises Sentry, and the only Sentry calls are its capture paths', () => {
    // App.tsx inits and wraps; reportHandledError is the one capture path. A new direct call
    // (addBreadcrumb, setContext, captureMessage...) belongs in this inventory first, since
    // everything it sends must still reach the scrubber through Sentry.init's hooks.
    const SRC = path.join(__dirname, '..');
    const sites = sentryCallSites(SRC);

    expect(sites).toContain('utils/reportHandledError.ts:captureException');
    expect(sites.filter((site) => site !== 'utils/reportHandledError.ts:captureException')).toEqual([]);
  });

  it('imports the SDK only as the Sentry namespace, so no call escapes the inventory above', () => {
    const SRC = path.join(__dirname, '..');

    expect(sentryImportSites(SRC)).toEqual(['utils/reportHandledError.ts:* as Sentry from @sentry/react-native']);
    expect(sentryImports(layout)).toEqual(['* as Sentry from @sentry/react-native']);
  });

  it('catches a named import, an aliased namespace and a require', () => {
    expect(sentryImports("import { captureMessage } from '@sentry/react-native';")).toEqual([
      '{ captureMessage } from @sentry/react-native',
    ]);
    expect(sentryImports("import * as S from '@sentry/core';")).toEqual(['* as S from @sentry/core']);
    expect(sentryImports("const S = require('@sentry/react-native');")).toEqual(['require @sentry/react-native']);
  });

  it('finds the init options, and nothing when there is no init', () => {
    expect(initOptions('import { beforeBreadcrumb } from x;\n')).toBe('');
    expect(init).toContain('dsn: SENTRY_DSN');
    expect(init).not.toContain('import');
  });
});
