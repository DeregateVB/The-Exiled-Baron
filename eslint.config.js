import tseslint from 'typescript-eslint';

// Package boundaries: app -> sim, content. sim -> content (types only). content -> nothing.
// Inside app, only the worker runs sim; the page talks to it through protocol.ts.
// Both reach browser storage through platform.

const SIM_BOUNDARY = 'sim may only import its own files and types from @exiled-baron/content.';
const CONTENT_BOUNDARY = 'content may only import its own files.';
const PAGE_BOUNDARY =
  'the page may only import types from sim. It reaches the simulation through the worker protocol.';
const PLATFORM_BOUNDARY =
  'platform wraps browser storage for page and worker. It may only import its own files and types from sim.';
const WORKER_BOUNDARY = 'the worker must not depend on the page.';
const LIST_2_BOUNDARY = 'List 2 is not playable. Only checks may read it, never sim, page or worker.';
const LIST_2 = { regex: '^@exiled-baron/content/', message: LIST_2_BOUNDARY };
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
            LIST_2,
          ],
        },
      ],
      'no-restricted-syntax': noDynamicImport(SIM_BOUNDARY),
    },
  },
  {
    files: ['packages/app/src/**/*.ts'],
    ignores: ['packages/app/src/worker/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^@exiled-baron/sim(/|$)', allowTypeImports: true, message: PAGE_BOUNDARY },
            { regex: '^(\\.\\.?/)+worker(/|$)', message: PAGE_BOUNDARY },
            { regex: siblingPackage('sim', 'content', 'tools'), message: PAGE_BOUNDARY },
            LIST_2,
          ],
        },
      ],
      'no-restricted-syntax': noDynamicImport(PAGE_BOUNDARY),
    },
  },
  {
    files: ['packages/app/src/platform/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^@exiled-baron/sim$', allowTypeImports: true, message: PLATFORM_BOUNDARY },
            { regex: '^(?!\\./|@exiled-baron/sim$)', message: PLATFORM_BOUNDARY },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/app/src/worker/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^(\\.\\.?/)+(ui|main\\.ts)(/|$)', message: WORKER_BOUNDARY },
            { regex: siblingPackage('sim', 'content', 'tools'), message: WORKER_BOUNDARY },
            LIST_2,
          ],
        },
      ],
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
