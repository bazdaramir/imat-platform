// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/**
 * Bans Persian/Arabic locales and locale-less formatting calls (requirement G1 / §3.5).
 * All number/date formatting must go through packages/shared/src/format.ts.
 */
const localeRules = [
  {
    selector: 'Literal[value=/^(fa|fa-IR|ar|ar-.*)$/]',
    message: 'Persian/Arabic locales are banned. Use formatters from @imat/shared (en-US / en-GB).',
  },
  {
    selector:
      'CallExpression[callee.property.name=/^(toLocaleString|toLocaleDateString|toLocaleTimeString)$/][arguments.length=0]',
    message: 'Bare toLocale*String() is banned. Use formatNumber/formatDateTime from @imat/shared.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      'playwright-report/**',
      'test-results/**',
      'apps/api/prisma/migrations/**',
      'apps/api/storage*/**',
      'docs/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      'no-restricted-syntax': ['error', ...localeRules],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
  // The optional Persian interface (client request, Nov 2026): only the files that choose the UI language may name it.
  // Formatting stays on the en-US / en-GB formatters everywhere, so numbers and dates keep Latin digits.
  {
    files: [
      'packages/shared/src/site-content.ts',
      'packages/shared/src/site-defaults.ts',
      'packages/ui/src/i18n/index.ts',
      'packages/ui/src/components/LangSwitch.tsx',
      'apps/admin/src/pages/SiteContentPage.tsx',
      'apps/api/src/site/site.service.ts',
      'apps/api/test/site-content.spec.ts',
    ],
    rules: { 'no-restricted-syntax': ['error', localeRules[1]] },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: [
      'apps/admin/**/*.{ts,tsx}',
      'apps/candidate/**/*.{ts,tsx}',
      'packages/ui/**/*.{ts,tsx}',
    ],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
);
