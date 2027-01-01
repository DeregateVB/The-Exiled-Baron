import tseslint from 'typescript-eslint';

// Package boundaries: app -> sim, content. sim -> content (types only). content -> nothing.

const SIM_BOUNDARY = 'sim may only import its own files and types from @exiled-baron/content.';
const CONTENT_BOUNDARY = 'content may only import its own files.';
const NON_DETERMINISTIC = 'sim must stay deterministic and headless: time and randomness are passed in.';

/** Relative paths that climb out of one package into another. */
const siblingPackage = (...names) => `^(\\.\\.?/)+(packages/)?(${names.join('|')})(/|$)`;

const noDynamicImport = (message) => ['error', { selector: 'ImportExpression', message }];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  ...tseslint.configs.strict,
  {
    files: ['packages/content/src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^[^.]', message: CONTENT_BOUNDARY },
            { regex: siblingPackage('app', 'sim', 'tools'), message: CONTENT_BOUNDARY },
          ],
        },
      ],
      'no-restricted-syntax': noDynamicImport(CONTENT_BOUNDARY),
    },
  },
  {
    files: ['packages/sim/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^@exiled-baron/(app|tools)(/|$)', message: SIM_BOUNDARY },
            { regex: siblingPackage('app', 'tools'), message: SIM_BOUNDARY },
          ],
        },
      ],
      'no-restricted-syntax': noDynamicImport(SIM_BOUNDARY),
    },
  },
  {
    // Tests may use vitest; shipped sim code gets the full restriction.
    files: ['packages/sim/src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^@exiled-baron/content$', allowTypeImports: true, message: SIM_BOUNDARY },
            { regex: '^(?!\\.|@exiled-baron/content$)', message: SIM_BOUNDARY },
            { regex: siblingPackage('app', 'content', 'tools'), message: SIM_BOUNDARY },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: NON_DETERMINISTIC },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'Date',
          'performance',
          'crypto',
          'process',
          'globalThis',
          'window',
          'self',
          'document',
          'navigator',
          'localStorage',
          'indexedDB',
          'fetch',
          'setTimeout',
          'setInterval',
          'setImmediate',
          'queueMicrotask',
          'requestAnimationFrame',
        ].map((name) => ({ name, message: NON_DETERMINISTIC })),
      ],
    },
  },
);
