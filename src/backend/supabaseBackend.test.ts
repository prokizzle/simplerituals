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
// it goes through loadSupabaseBackend. One static import anywhere else puts supabase-js back.
// Type-only imports are erased, and linkingConfig.ts reads one env var and imports nothing.
const SRC = join(__dirname, '..');
const ALLOWED_STATIC = new Set(['linkingConfig']);
const SUPABASE_IMPORT = /^import\s+(?!type\b)[^;]*?from\s+'(?:\.\.?\/)+(?:[\w/]*\/)?supabase\/(\w+)'/gm;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'supabase' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the release bundle boundary', () => {
  it('reaches src/supabase at runtime only through supabaseModules.ts', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !file.endsWith(join('backend', 'supabaseModules.ts')))
      .flatMap((file) =>
        [...readFileSync(file, 'utf8').matchAll(SUPABASE_IMPORT)]
          .filter(([, name]) => !ALLOWED_STATIC.has(name))
          .map(([, name]) => `${relative(SRC, file)} -> supabase/${name}`),
      );
    expect(offenders).toEqual([]);
  });

  it('keeps @supabase/supabase-js inside src/supabase', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => /^import\s+(?!type\b)[^;]*?from\s+'@supabase\//m.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
