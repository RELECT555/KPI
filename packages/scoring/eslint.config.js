// The formula shared by both apps (docs/architecture/01-monorepo.md §2-3):
// pure functions. No Node, no DOM, no framework, no app, no dependencies.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'react', 'react-*', 'fastify', '@fastify/*', 'drizzle-orm', 'drizzle-orm/*', '@kpi/*', '**/apps/*'],
              message: 'scoring is pure: no Node, DOM, framework or app imports.',
            },
          ],
        },
      ],
    },
  },
);
