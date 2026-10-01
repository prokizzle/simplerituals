import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactPlugin from 'eslint-plugin-react';
import unicorn from 'eslint-plugin-unicorn';

export default [
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      react: reactPlugin,
      unicorn,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      // One component per file — the core modularity rule.
      'react/no-multi-comp': ['error', { ignoreStateless: false }],

      // Files over 200 real lines error; component functions over 80 warn.
      'max-lines': [
        'error',
        { max: 200, skipBlankLines: true, skipComments: true },
      ],
      'max-lines-per-function': [
        'warn',
        { max: 80, skipBlankLines: true, skipComments: true, IIFEs: false },
      ],

      // --- Unicorn: correctness (error) ---
      // Use .includes() instead of .indexOf() !== -1
      'unicorn/prefer-includes': 'error',
      // Use Array.isArray() not instanceof Array (works across realms)
      'unicorn/no-instanceof-array': 'error',
      // throw new Error(), never throw Error() without new
      'unicorn/throw-new-error': 'error',
      // Use === undefined, not typeof x === 'undefined'
      'unicorn/no-typeof-undefined': 'error',

      // --- Core ESLint: style (warn) ---
      // Use {...obj} spread over Object.assign({}, obj) — aligns with immutability rules
      'prefer-object-spread': 'warn',

      // --- Unicorn: style (warn) ---
      // Prefer ternary over single-branch if/else assignments
      'unicorn/prefer-ternary': 'warn',
      // No if in else when the else could be an else-if
      'unicorn/no-lonely-if': 'warn',
      // Use .flatMap() over .map().flat()
      'unicorn/prefer-array-flat-map': 'warn',
      // Use Number.parseInt / Number.isNaN over global parseInt / isNaN
      'unicorn/prefer-number-properties': 'warn',
      // catch {} not catch (_e) {} when binding unused
      'unicorn/prefer-optional-catch-binding': 'warn',
      // Use .slice() over .substring() / .substr()
      'unicorn/prefer-string-slice': 'warn',
      // Use ?? / || over ternary for nullish fallbacks
      'unicorn/prefer-logical-operator-over-ternary': 'warn',

      // --- Unicorn: disabled (RN-hostile) ---
      // These rules produce noise or conflict with RN patterns — explicitly off
      // so enabling unicorn/recommended later won't silently activate them.
      'unicorn/prevent-abbreviations': 'off',    // props/ref/nav/etc all fine in RN
      'unicorn/no-array-for-each': 'off',        // forEach idiomatic in RN callbacks
      'unicorn/prefer-module': 'off',            // conflicts with Metro bundler
      'unicorn/no-nested-ternary': 'off',        // StyleSheet patterns use them
    },
  },
  {
    // Test files: describe blocks and fixture tables legitimately run long.
    files: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'react/no-multi-comp': 'off',
    },
  },
  {
    // A copy of GoodParts' Sentry scrubber, held identical below its header by a parity test
    // (SIM-237), so it cannot be split to fit the line limit without forking it.
    files: ['src/observability/sentryScrub.ts'],
    rules: {
      'max-lines': 'off',
    },
  },
  {
    // Allow multiple exports in type/constant files — not components.
    files: ['src/**/types.ts', 'src/**/*.types.ts'],
    rules: {
      'react/no-multi-comp': 'off',
    },
  },
];
