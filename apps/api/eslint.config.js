// Layer and module-graph enforcement (domain <- application <- adapters; only
// `ports/` across modules, along docs/architecture/module-graph.json), plus
// typescript-eslint recommended correctness rules.
//
// This file is the ONLY mechanical enforcement of the architecture. Treat a
// boundaries/dependencies error as a design error, never as a lint annoyance to
// silence with an eslint-disable (docs/architecture/03-modularity.md, 02-engineering.md). The
// rules are generated in ./eslint/module-graph.js; ./eslint/boundaries.test.js
// proves that each prohibition still fires.
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';
import { moduleBoundaries } from './eslint/module-graph.js';

// Workspace boundaries (docs/architecture/01-monorepo.md §2): apps never
// import each other; packages are imported only through their root entry.
const workspaceImports = [
  {
    // Relative paths too: from src/ `../../../web/...` reaches apps/web.
    group: ['@kpi/api', '@kpi/api/*', '@kpi/web', '@kpi/web/*', '**/apps/*', '**/web/src/**'],
    message: 'apps/* never import each other.',
  },
  {
    group: ['@kpi/*/src', '@kpi/*/src/*', '@kpi/*/dist/*'],
    message: 'Import a workspace package only from its root.',
  },
];

export default tseslint.config(
  // Fixtures break the rules on purpose; boundaries.test.js lints them.
  { ignores: ['dist/**', 'node_modules/**', 'eslint/fixtures/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: workspaceImports }] },
  },
  moduleBoundaries(boundaries),
  {
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
);
