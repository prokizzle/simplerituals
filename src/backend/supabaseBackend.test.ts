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
// it goes through loadSupabaseBackend. One static import anywhere else puts supabase-js back: of a
// src/supabase module, of supabaseModules.ts itself, or a re-export of either (goodparts-2pc).
// Type-only imports and exports are erased, and linkingConfig.ts reads one env var and imports
// nothing. supabaseBackend.ts reaches supabaseModules.ts by dynamic import, which is not static.
const SRC = join(__dirname, '..');
const BARREL = join('backend', 'supabaseModules.ts');
const ALLOWED_SUPABASE_MODULES = new Set(['linkingConfig']);

const STATIC_FORMS = [
  /^\s*(?:import|export)\s+(?!type\b)[^;]*?\sfrom\s+'([^']+)'/gm,
  /^\s*import\s+'([^']+)'/gm,
  /\brequire\(\s*'([^']+)'\s*\)/g,
];

/** The module specifiers a source file loads at runtime, statically. */
function runtimeSpecifiers(source: string): string[] {
  return STATIC_FORMS.flatMap((form) => [...source.matchAll(form)].map(([, specifier]) => specifier));
}

/** Why a static runtime import of `specifier` from `file` breaks the boundary, or null. */
function boundaryBreach(file: string, specifier: string): string | null {
  if (specifier.startsWith('@supabase/')) return specifier;
  if (/(?:^|\/)supabaseModules$/.test(specifier)) return 'backend/supabaseModules';
  const name = /(?:^|\/)supabase\/(\w+)$/.exec(specifier)?.[1];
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
  runtimeSpecifiers(source).flatMap((specifier) => boundaryBreach(file, specifier) ?? []);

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
  ])('catches %j', (source, breach) => {
    expect(breaches('backend/reads.ts', source)).toEqual([breach]);
  });

  it.each([
    "import type { SupabaseBackend } from './supabaseBackend';",
    "export type SupabaseBackend = typeof import('./supabaseModules');",
    "import type { RitualRow } from '../supabase/mappers';",
    "export type { BindReporter } from '../supabase/sessionBindTypes';",
    "import { isLinkingEnabled } from '../supabase/linkingConfig';",
    "const load = () => import('./supabaseModules');",
  ])('allows %j', (source) => {
    expect(breaches('backend/reads.ts', source)).toEqual([]);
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
