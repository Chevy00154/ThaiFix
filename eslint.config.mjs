// ESLint flat config — ThaiFix quality gates (task 1.9, .docs/6_TASKS.md).
//
// Rule 2/3 enforcement (5_AI_RULES.md): the privacy bans below apply to
// **shipped code (src/**)** only — scripts/** are Node dev tools (build-dict
// legitimately fetches wordlists) and remain lintable but un-restricted.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'releases/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Shipped extension code — browser context.
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, chrome: 'readonly' },
    },
    rules: {
      'no-console': ['error'], // log.ts override below is the ONLY sanctioned sink
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // The sanctioned console sink (2_ARCHITECTURE.md §5, privacy-shaped API).
  { files: ['src/shared/log.ts'], rules: { 'no-console': 'off' } },

  // ── Rule 2/3 privacy bans: no network, no eval, no HTML injection, no
  //    dynamic imports (MV3 no-remote-code), anywhere in shipped code. ──
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='fetch']",
          message: 'Rule 3 (privacy): fetch() is banned in shipped code.',
        },
        {
          selector: "NewExpression[callee.name='XMLHttpRequest']",
          message: 'Rule 3 (privacy): XMLHttpRequest is banned in shipped code.',
        },
        {
          selector: "NewExpression[callee.name='WebSocket']",
          message: 'Rule 3 (privacy): WebSocket is banned in shipped code.',
        },
        {
          selector: "NewExpression[callee.name='EventSource']",
          message: 'Rule 3 (privacy): EventSource is banned in shipped code.',
        },
        {
          selector: "CallExpression[callee.property.name='sendBeacon']",
          message: 'Rule 3 (privacy): sendBeacon is banned in shipped code.',
        },
        {
          selector: "CallExpression[callee.name='eval']",
          message: 'Rule 3 (privacy): eval is banned.',
        },
        {
          selector: "NewExpression[callee.name='Function']",
          message: 'Rule 3 (privacy): new Function() is banned.',
        },
        {
          selector: "AssignmentExpression[left.property.name='innerHTML']",
          message: 'Rule 3 (privacy): innerHTML assignment banned — use textContent.',
        },
        {
          selector: "AssignmentExpression[left.property.name='outerHTML']",
          message: 'Rule 3 (privacy): outerHTML assignment banned.',
        },
        {
          selector: "CallExpression[callee.object.name='document'][callee.property.name='write']",
          message: 'Rule 3 (privacy): document.write is banned.',
        },
        {
          selector: 'ImportExpression',
          message: 'MV3 no-remote-code: dynamic import() is banned; use static imports.',
        },
      ],
    },
  },

  // ── Import boundary (2_ARCHITECTURE.md §4.3/§5): the engine stays pure —
  //    no DOM access, no chrome.* APIs, no content/background imports. ──
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'chrome',
          message: 'engine must stay pure (no chrome.*) — 2_ARCHITECTURE.md §4.3.',
        },
        {
          name: 'document',
          message: 'engine must stay pure (no DOM) — CI-enforced boundary.',
        },
        { name: 'window', message: 'engine must stay pure (no DOM) — CI-enforced boundary.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/content/**', '**/background/**'],
              message: 'engine must not import content/background — 2_ARCHITECTURE.md §4.3.',
            },
          ],
        },
      ],
    },
  },

  // Node dev tooling (build/lint/audit scripts) — unrestricted, console allowed.
  {
    files: ['scripts/**/*.mjs', '*.mjs', 'test/integration/**/*.mjs', 'store/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, chrome: 'readonly' },
    },
    rules: { 'no-console': 'off' },
  },
);
