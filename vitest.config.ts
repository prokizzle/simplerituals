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
      thresholds: {
        statements: 15,
        branches: 5,
        functions: 15,
        lines: 15,
      },
    },
  },
});
