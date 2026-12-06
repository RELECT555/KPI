// FSD import-boundary enforcement only.
// rslint (npm run lint) handles JS/TS/React correctness rules; this ESLint
// config exists solely to enforce the Feature-Sliced Design layer direction:
//   app > pages > widgets > features > entities > shared
// A layer may import only from lower layers (and, pragmatically, its own layer
// for same-slice internals / allowed same-layer widget reuse). Upward imports
// (e.g. shared -> entities) are reported as errors.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // Global ignores (must be its own entry to apply repo-wide, not just to a
  // config block that also sets `files`). Keeps the built bundle out of scope.
  { ignores: ['dist/**', 'node_modules/**'] },
  { plugins: { '@typescript-eslint': tseslint.plugin } },
  // Workspace boundaries (docs/architecture/01-monorepo.md §2): apps never
  // import each other; packages are imported only through their root entry.
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@kpi/api', '@kpi/api/*', '@kpi/web', '@kpi/web/*', '**/apps/*'],
              message: 'apps/* never import each other.',
            },
            {
              group: ['@kpi/*/src', '@kpi/*/src/*', '@kpi/*/dist/*'],
              message: 'Import a workspace package only from its root.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app', mode: 'folder' },
        {
          type: 'pages',
          pattern: 'src/pages/*',
          mode: 'folder',
          capture: ['slice'],
        },
        {
          type: 'widgets',
          pattern: 'src/widgets/*',
          mode: 'folder',
          capture: ['slice'],
        },
        {
          type: 'features',
          pattern: 'src/features/*',
          mode: 'folder',
          capture: ['slice'],
        },
        {
          type: 'entities',
          pattern: 'src/entities/*',
          mode: 'folder',
          capture: ['slice'],
        },
        {
          type: 'shared',
          pattern: 'src/shared/*',
          mode: 'folder',
          capture: ['segment'],
        },
      ],
      'boundaries/ignore': ['**/*.test.{ts,tsx}'],
      'import/resolver': {
        typescript: { project: './tsconfig.json' },
      },
    },
    rules: {
      'boundaries/element-types': [
        'error',
        {
          default: 'disallow',
          rules: [
            {
              from: ['app'],
              allow: [
                'app',
                'pages',
                'widgets',
                'features',
                'entities',
                'shared',
              ],
            },
            {
              from: ['pages'],
              allow: ['pages', 'widgets', 'features', 'entities', 'shared'],
            },
            {
              from: ['widgets'],
              allow: ['widgets', 'features', 'entities', 'shared'],
            },
            { from: ['features'], allow: ['features', 'entities', 'shared'] },
            { from: ['entities'], allow: ['entities', 'shared'] },
            { from: ['shared'], allow: ['shared'] },
          ],
        },
      ],
    },
  },
);
