import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Core react-native SafeAreaView is iOS-only: on Android it is a plain View, so
// a sheet wrapped in it runs under the status and navigation bars once the app
// is edge-to-edge. react-native-safe-area-context's SafeAreaView measures its
// own insets natively on both platforms, Modal included, without a provider.

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const CORE_IMPORT = /import\s*\{[^}]*\bSafeAreaView\b[^}]*\}\s*from\s*'react-native'/;

describe('SafeAreaView source', () => {
  it('never comes from core react-native', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => CORE_IMPORT.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));

    expect(offenders).toEqual([]);
  });

  it.each(['SignInSheet', 'GoogleReauthenticationSheet', 'AddRitualSheet', 'DaysSheet'])(
    '%s takes it from react-native-safe-area-context',
    (name) => {
      const source = readFileSync(join(SRC, 'components', `${name}.tsx`), 'utf8');

      expect(source).toContain("import { SafeAreaView } from 'react-native-safe-area-context';");
    },
  );
});
