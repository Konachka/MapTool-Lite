import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const processBoundaries = (forbidden) => ({
  'no-restricted-imports': ['error', { patterns: forbidden }],
});

export default tseslint.config(
  { ignores: ['node_modules', 'out', 'dist', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['*.js'], languageOptions: { globals: globals.node } },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...processBoundaries(['electron', 'node:*', '**/main/*', '**/preload/*']),
    },
  },
  {
    files: ['src/shared/**/*.ts'],
    rules: processBoundaries([
      'electron',
      'node:*',
      'react',
      '**/main/*',
      '**/preload/*',
      '**/renderer/*',
    ]),
  },
);
