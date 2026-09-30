import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Render RN components in jsdom by resolving react-native to its web build.
  // Logic tests don't import 'react-native', so this only affects component tests.
  resolve: {
    alias: { 'react-native': 'react-native-web' },
  },
  // RN injects __DEV__ at build; define it for code under test that branches on it.
  define: { __DEV__: false },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'src/**/__tests__/**',
      ],
      // Floors sit about two points under the coverage measured on 2026-09-29
      // (statements 86.09, branches 80.15, functions 84.06, lines 87.24), so a
      // real drop fails CI (SIM-208). Raise them as coverage climbs; don't lower
      // them to get a change through.
      thresholds: {
        statements: 84,
        branches: 78,
        functions: 82,
        lines: 85,
      },
    },
  },
});
