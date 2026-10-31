import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { modulesLoaded } = vi.hoisted(() => ({ modulesLoaded: vi.fn() }));
vi.mock('./supabaseModules', () => {
  modulesLoaded();
  return { fetchRitualsSupabase: vi.fn() };
});

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  modulesLoaded.mockReset();
});

describe('loadSupabaseBackend', () => {
  it('loads the Supabase implementation outside a production build', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const { loadSupabaseBackend } = await import('./supabaseBackend');
    const backend = await loadSupabaseBackend();
    expect(backend.fetchRitualsSupabase).toBeTypeOf('function');
    expect(modulesLoaded).toHaveBeenCalledOnce();
  });

  it('rejects in a production build without loading it', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { loadSupabaseBackend } = await import('./supabaseBackend');
    await expect(loadSupabaseBackend()).rejects.toThrow('The Supabase backend is not in release builds');
    expect(modulesLoaded).not.toHaveBeenCalled();
  });
});

// SIM-210: Metro drops the Supabase tree from a release bundle only while every runtime import of
// it goes through loadSupabaseBackend. Any other load puts supabase-js back: of a src/supabase
// module, of supabaseModules.ts itself, or a re-export of either (goodparts-2pc), in either quote
// style, with or without a source extension, static or by dynamic import (goodparts-bg0). Metro on
// native bundles a dynamic import it does not fold away, so only supabaseBackend.ts, whose guard
// it folds, may load by dynamic import. Type-only imports and exports are erased, and
// linkingConfig.ts reads one env var and imports nothing.
const SRC = join(__dirname, '..');
const BARREL = join('backend', 'supabaseModules.ts');
const GATEWAY = join('backend', 'supabaseBackend.ts');
const ALLOWED_SUPABASE_MODULES = new Set(['linkingConfig']);

const SPECIFIER = `['"]([^'"]+)['"]`;
const STATIC_FORMS = [
  new RegExp(String.raw`^\s*(?:import|export)\s+(?!type\b)[^;]*?\sfrom\s+${SPECIFIER}`, 'gm'),
  new RegExp(String.raw`^\s*import\s+${SPECIFIER}`, 'gm'),
  new RegExp(String.raw`\brequire\(\s*${SPECIFIER}\s*\)`, 'g'),
];
// `typeof import('…')` is a type, erased like any other.
const DYNAMIC_FORM = new RegExp(String.raw`(?<!typeof\s+)\bimport\(\s*${SPECIFIER}\s*\)`, 'g');

/** The module specifiers a source file loads at runtime: static forms, and dynamic outside the gateway. */
function runtimeSpecifiers(file: string, source: string): string[] {
  const forms = file.endsWith(GATEWAY) ? STATIC_FORMS : [...STATIC_FORMS, DYNAMIC_FORM];
  return forms.flatMap((form) => [...source.matchAll(form)].map(([, specifier]) => specifier));
}

/** The specifier as Metro resolves it: no source extension, a directory as its index. */
function normalise(specifier: string): string {
  const bare = specifier.replace(/\.(?:tsx?|jsx?|mjs|cjs)$/, '');
  return /(?:^|\/)supabase$/.test(bare) ? `${bare}/index` : bare;
}

/** Why a runtime load of `specifier` from `file` breaks the boundary, or null. */
function boundaryBreach(file: string, specifier: string): string | null {
  const target = normalise(specifier);
  if (target.startsWith('@supabase/')) return target;
  if (/(?:^|\/)supabaseModules$/.test(target)) return 'backend/supabaseModules';
  const name = /(?:^|\/)supabase\/(\w+)$/.exec(target)?.[1];
  if (name === undefined || ALLOWED_SUPABASE_MODULES.has(name) || file.endsWith(BARREL)) return null;
  return `supabase/${name}`;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'supabase' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const breaches = (file: string, source: string) =>
  runtimeSpecifiers(file, source).flatMap((specifier) => boundaryBreach(file, specifier) ?? []);

describe('the release bundle boundary', () => {
  it.each([
    ["import { fetchRitualsSupabase } from './supabaseModules';", 'backend/supabaseModules'],
    ["export { fetchRitualsSupabase } from './supabaseModules';", 'backend/supabaseModules'],
    ["export * from '../supabase/reads';", 'supabase/reads'],
    ["import {\n  writeRitualSupabase,\n} from '../supabase/writes';", 'supabase/writes'],
    ["import { type RitualRow, toRow } from '../supabase/mappers';", 'supabase/mappers'],
    ["import '../supabase/config';", 'supabase/config'],
    ["const sb = require('./supabaseModules');", 'backend/supabaseModules'],
    ["import { createClient } from '@supabase/supabase-js';", '@supabase/supabase-js'],
    ['export * from "../supabase/reads";', 'supabase/reads'],
    ['const sb = require("./supabaseModules");', 'backend/supabaseModules'],
    ["const sb = require('./supabaseModules.ts');", 'backend/supabaseModules'],
    ["import { fetchRitualsSupabase } from '../supabase/reads.ts';", 'supabase/reads'],
    ["export { x } from '../supabase/writes.js';", 'supabase/writes'],
    ["import { x } from '../supabase/index';", 'supabase/index'],
    ["import { x } from '../supabase';", 'supabase/index'],
    ["const sb = await import('./supabaseModules');", 'backend/supabaseModules'],
    ['const reads = import("../supabase/reads");', 'supabase/reads'],
  ])('catches %j', (source, breach) => {
    expect(breaches('backend/reads.ts', source)).toEqual([breach]);
  });

  it.each([
    "import type { SupabaseBackend } from './supabaseBackend';",
    "export type SupabaseBackend = typeof import('./supabaseModules');",
    "import type { RitualRow } from '../supabase/mappers';",
    "export type { BindReporter } from '../supabase/sessionBindTypes';",
    "import { isLinkingEnabled } from '../supabase/linkingConfig';",
    'import { isLinkingEnabled } from "../supabase/linkingConfig.ts";',
  ])('allows %j', (source) => {
    expect(breaches('backend/reads.ts', source)).toEqual([]);
  });

  it('lets only supabaseBackend.ts load the barrel by dynamic import', () => {
    expect(breaches(GATEWAY, "const load = () => import('./supabaseModules');")).toEqual([]);
  });

  it('lets only supabaseModules.ts re-export src/supabase', () => {
    expect(breaches(BARREL, "export { linkApple } from '../supabase/accountLinking';")).toEqual([]);
  });

  it('holds across src/', () => {
    const offenders = sourceFiles(SRC).flatMap((file) =>
      breaches(file, readFileSync(file, 'utf8')).map((breach) => `${relative(SRC, file)} -> ${breach}`),
    );
    expect(offenders).toEqual([]);
  });
});
