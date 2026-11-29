// Shared base ESLint config (TS). Used by all workspaces via nest.js / next.js
// or directly (shared, e2e). Prettier formats, ESLint checks only the code.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Generated and build files: never linted. */
export const ignores = {
  name: 'desert-web/ignores',
  ignores: [
    '**/dist/**',
    '**/.next/**',
    '**/out/**',
    '**/next-env.d.ts',
    '**/coverage/**',
    '**/.turbo/**',
    '**/test-results/**',
    '**/playwright-report/**',
    '**/.logs/**',
  ],
};

/** Rules that all workspaces use the same way. */
export const sharedRules = {
  name: 'desert-web/rules',
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
        destructuredArrayIgnorePattern: '^_',
        ignoreRestSiblings: true,
      },
    ],
  },
};

export default defineConfig(
  ignores,
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    name: 'desert-web/node-globals',
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.node,
    },
  },
  {
    // CommonJS files (e.g. jest.config.js): require/module.exports are allowed.
    name: 'desert-web/commonjs',
    files: ['**/*.cjs', '**/jest.config.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  sharedRules,
  prettier,
);
